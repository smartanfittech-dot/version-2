/**
 * Clip reach maps endpoint
 *
 * GET ?path=gym_sessions/{uid}/{sessionId}/output/{clip}.anim.bin.br
 *
 * Returns movements.json verbatim, decoded by the browser (lib/sessions/movements.ts
 * builds/validates it there, the same split as analysis.json's decoding there).
 *
 * 404 when the pipeline hasn't written one for this clip — most clips, until
 * the reach-map pass runs on every exercise, not just the digital goniometer.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminBucket } from '@/lib/firebase/admin';
import { CLIP_PATH, canReviewPatient } from '@/lib/sessions/records';
import { analysisBase } from '@/lib/sessions/analysis';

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
    const [json] = await adminBucket().file(`${analysisBase(path)}movements.json`).download();
    return NextResponse.json(JSON.parse(json.toString()), {
      // Written once by the pipeline and never revised.
      headers: { 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 404) return NextResponse.json({ error: 'No reach maps for this clip.' }, { status: 404 });
    console.error('[sessions/movements]', path, error);
    return NextResponse.json({ error: 'Could not read the reach maps.' }, { status: 500 });
  }
}
