/**
 * Live patient messages
 *
 * GET  an event stream (text/event-stream). While it is open, every message a
 *      patient sends from the phone is copied into this physiotherapist's
 *      inbox (lib/messaging/mirror) - which the Messages tab already listens
 *      to, so it appears there at once. Each copy sends `data: {"copied":N}`.
 *
 * Opened by the dashboard on every page, so messages arrive wherever the
 * physio is. A heartbeat comment every 25 seconds keeps proxies from cutting
 * an idle connection; EventSource reconnects on its own if one does.
 */

import { getCurrentUser } from '@/lib/auth/session';
import { watchPhysioMessages } from '@/lib/messaging/mirror';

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
      let closed = false;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          stop();
        }
      };

      const unwatch = watchPhysioMessages(user.uid, (copied) => send(`data: ${JSON.stringify({ copied })}\n\n`));
      const heartbeat = setInterval(() => send(': keep-alive\n\n'), HEARTBEAT_MS);
      // Say the stream is up, so the client knows messages are flowing.
      send(': connected\n\n');

      stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unwatch();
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
      'X-Accel-Buffering': 'no',
    },
  });
}
