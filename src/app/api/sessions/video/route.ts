/**
 * Session video endpoint
 *
 * GET ?path=gym_sessions/{patientUid}/{sessionId}/videos/{file}.mp4
 *
 * Serves the original video recordings from patient exercise sessions.
 * Similar to /api/sessions/clip but for MP4 videos instead of .anim.bin.br files.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminBucket } from '@/lib/firebase/admin';
import { canReviewPatient } from '@/lib/sessions/records';

// Match: gym_sessions/{patientUid}/{sessionId}/videos/{exerciseId}.mp4
const VIDEO_PATH = /^gym_sessions\/([^/]+)\/[^/]+\/videos\/[^/]+\.mp4$/;

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });

  const path = request.nextUrl.searchParams.get('path') ?? '';
  const match = VIDEO_PATH.exec(path);
  if (!match || path.includes('..')) {
    return NextResponse.json({ error: 'Not a session video path.' }, { status: 400 });
  }

  const patientUid = match[1];
  if (!(await canReviewPatient(user, patientUid))) {
    return NextResponse.json({ error: 'Not your patient.' }, { status: 403 });
  }

  try {
    const [stored] = await adminBucket().file(path).download();

    return new NextResponse(new Uint8Array(stored), {
      headers: {
        'Content-Type': 'video/mp4',
        'Accept-Ranges': 'bytes',
        // Videos never change once uploaded
        'Cache-Control': 'private, max-age=86400',
      },
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 404) return NextResponse.json({ error: 'Video not found.' }, { status: 404 });
    console.error('[sessions/video]', path, error);
    return NextResponse.json({ error: 'Could not read the video.' }, { status: 500 });
  }
}
