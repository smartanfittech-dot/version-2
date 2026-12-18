/**
 * Clip display values endpoint
 *
 * GET ?path=gym_sessions/{uid}/{sessionId}/output/{clip}.anim.bin.br
 *
 * Returns the clip's display.npz - the numbers the patient app prints, and the
 * report's cards with the frame each was read on and what tapping it shows -
 * decoded to JSON (lib/sessions/display.ts). The geometry the browser does
 * not draw is left on the server, so the response is a few KB.
 *
 * 404 when the clip was analysed before display.npz existed (30 Sep 2026).
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminBucket } from '@/lib/firebase/admin';
import { CLIP_PATH, canReviewPatient } from '@/lib/sessions/records';
import { analysisBase } from '@/lib/sessions/analysis';
import { buildDisplay } from '@/lib/sessions/display';
import { readNpz } from '@/lib/sessions/npz';

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const path = request.nextUrl.searchParams.get('path') ?? '';
  const match = CLIP_PATH.exec(path);
  if (!match || path.includes('..')) {
    return NextResponse.json({ error: 'Not a session clip path.' }, { status: 400 });
  }

  if (!(await canReviewPatient(user, match[1]))) {
    return NextResponse.json({ error: 'Not your patient.' }, { status: 403 });
  }

  try {
    const [npz] = await adminBucket().file(`${analysisBase(path)}display.npz`).download();
    return NextResponse.json(buildDisplay(readNpz(npz)), {
      // Written once by the pipeline and never revised.
      headers: { 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 404) return NextResponse.json({ error: 'No display values for this clip.' }, { status: 404 });
    console.error('[sessions/display]', path, error);
    return NextResponse.json({ error: 'Could not read the display values.' }, { status: 500 });
  }
}
