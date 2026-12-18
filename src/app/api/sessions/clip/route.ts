/**
 * Session clip endpoint
 *
 * GET ?path=gym_sessions/{patientUid}/{sessionId}/output/{file}.anim.bin.br
 *
 * Storage rules let only the patient read their own recordings, so the
 * dashboard reads them here with the Admin SDK — after checking the signed-in
 * user may review that patient. The pipeline stores clips Brotli-compressed;
 * they are inflated here because browsers cannot decode Brotli from script.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { brotliDecompressSync } from 'node:zlib';
import { getCurrentUser } from '@/lib/auth/session';
import { adminBucket } from '@/lib/firebase/admin';
import { CLIP_PATH, canReviewPatient } from '@/lib/sessions/records';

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
    const [stored] = await adminBucket().file(path).download();
    const body = path.endsWith('.br') ? brotliDecompressSync(stored) : stored;
    return new NextResponse(new Uint8Array(body), {
      headers: {
        'Content-Type': 'application/octet-stream',
        // A clip never changes once the model has written it.
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 404) return NextResponse.json({ error: 'Clip not found.' }, { status: 404 });
    console.error('[sessions/clip]', path, error);
    return NextResponse.json({ error: 'Could not read the clip.' }, { status: 500 });
  }
}
