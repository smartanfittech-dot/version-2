/**
 * Live join-request count
 *
 * GET  an event stream (text/event-stream) of the signed-in physiotherapist's
 *      waiting join requests: `data: {"count":N,"requests":[...]}` once on
 *      connect, then again every time it changes - a patient asks, or a
 *      request is accepted or declined anywhere. `requests` is the same
 *      shape the Join requests page renders, so a dashboard open on that
 *      page updates the list itself, not just the sidebar count.
 *
 * It also keeps the notification bell in step (lib/notifications/joinRequests):
 * each waiting request gets a bell notification, and one accepted or declined
 * has its notification dismissed. The app writes requests straight to
 * Firestore, so this listener is where the dashboard first learns of one.
 *
 * The listener runs here, with the Admin SDK, rather than in the browser: the
 * requests sit on the patients' own `users` documents, which the security
 * rules let only that patient read, so a browser listener would be refused.
 * The stream closes with the page; a heartbeat comment every 25 seconds keeps
 * proxies from cutting an idle connection, and EventSource reconnects on its
 * own if one does.
 */

import { getCurrentUser } from '@/lib/auth/session';
import { joinRequestCandidates, waitingRequestOf, type PhysioJoinRequest } from '@/lib/patients/physioOnboarding';
import { dismissJoinRequests, joinNotificationId, notifyJoinRequests, type WaitingRequest } from '@/lib/notifications/joinRequests';

// A stream per open dashboard; never cached, never prerendered.
export const dynamic = 'force-dynamic';

const HEARTBEAT_MS = 25_000;

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || !user.roles.includes('physio')) {
    return new Response('Not a physiotherapist.', { status: 403 });
  }

  const encoder = new TextEncoder();
  let stop = () => {};

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let last = -1;
      let closed = false;
      /** The requests waiting at the last snapshot, by notification id - to tell which have since been settled. */
      let waitingBefore: Map<string, WaitingRequest> | null = null;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };

      const unsubscribe = joinRequestCandidates(user.uid).onSnapshot(
        (snap) => {
          const waiting = snap.docs.flatMap((d) => waitingRequestOf(d.id, d.data(), user.uid) ?? []);
          const now = new Map(waiting.map((r) => [joinNotificationId(r), r]));

          // The bell: every waiting request has its notification; settled ones leave it.
          const settled = waitingBefore ? [...waitingBefore].filter(([id]) => !now.has(id)).map(([, r]) => r) : [];
          waitingBefore = now;
          Promise.all([notifyJoinRequests(user.uid, waiting), dismissJoinRequests(user.uid, settled)]).catch((error) =>
            console.error('[join-requests/live] could not update the bell', error)
          );

          // Only real changes go out; a patient editing their profile is not news.
          const count = waiting.length;
          if (count === last) return;
          last = count;

          const requests: PhysioJoinRequest[] = waiting
            .map((r) => ({
              patientUid: r.patientUid,
              patientName: r.patientName,
              patientEmail: r.patientEmail,
              code: r.code,
              createdAt: r.requestedAt ? r.requestedAt.toDate().toISOString() : null,
            }))
            .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

          send(`data: ${JSON.stringify({ count, requests })}\n\n`);
        },
        (error) => {
          console.error('[join-requests/live] listener failed', error);
          stop();
        }
      );
      const heartbeat = setInterval(() => send(': keep-alive\n\n'), HEARTBEAT_MS);

      stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed by the client */
        }
      };
      request.signal.addEventListener('abort', stop);
    },
    cancel() {
      stop();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      // Tell nginx-style proxies not to buffer the stream.
      'X-Accel-Buffering': 'no',
    },
  });
}
