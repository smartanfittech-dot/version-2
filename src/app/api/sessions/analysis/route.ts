/**
 * Clip analysis endpoint
 *
 * GET ?path=gym_sessions/{uid}/{sessionId}/output/{clip}.anim.bin.br
 *
 * Returns the pipeline's analysis for that clip, slimmed for the browser:
 * `analysis.json` without its per-frame `frames` and `gauge` arrays (which are
 * ~90% of its ~900 KB), plus the per-frame series from `graphs/timeline.csv`,
 * which carries the same frame detail far more compactly. Of the gauge, only
 * the knee's `bend` flag is kept: it says which form `knee_deg` was saved in.
 *
 * 404 when the clip was modelled before the analysis pass existed.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { getCurrentUser } from '@/lib/auth/session';
import { adminBucket } from '@/lib/firebase/admin';
import { CLIP_PATH, canReviewPatient } from '@/lib/sessions/records';
import { analysisBase, type AnalysisTimeline, type ClipAnalysis } from '@/lib/sessions/analysis';

/** timeline.csv → one array per column, in frame order. */
function parseTimeline(csv: string): AnalysisTimeline | null {
  const lines = csv.trim().split('\n');
  if (lines.length < 2) return null;
  const columns = lines[0].split(',');
  const out: Record<string, number[]> = {};
  for (const name of columns) out[name] = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(',');
    for (let c = 0; c < columns.length; c++) {
      // Blank and non-numeric cells (a pending tempo, a True/False flag) become
      // NaN rather than 0, so a chart skips them instead of drawing a floor.
      const raw = cells[c];
      out[columns[c]].push(raw === undefined || raw === '' ? NaN : Number(raw));
    }
  }
  return out as AnalysisTimeline;
}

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

  const base = analysisBase(path);
  const bucket = adminBucket();

  try {
    const [json] = await bucket.file(`${base}analysis.json`).download();
    const parsed = JSON.parse(json.toString()) as Record<string, unknown> & {
      frames?: unknown;
      gauge?: { label?: string; bend?: boolean }[];
    };
    // Newer clips mark on the knee gauge that its series were saved as bend.
    const knee = Array.isArray(parsed.gauge) ? parsed.gauge.find((g) => g?.label === 'knee') : undefined;

    // The timeline is optional: some clips have the JSON and no graphs.
    const timeline = await bucket
      .file(`${base}graphs/timeline.csv`)
      .download()
      .then(([csv]) => parseTimeline(csv.toString()))
      .catch(() => null);

    const analysis: ClipAnalysis = {
      exercise: String(parsed.exercise ?? ''),
      fps: Number(parsed.fps) || 0,
      frameCount: Number(parsed.n_frames) || 0,
      summary: (parsed.summary as ClipAnalysis['summary']) ?? null,
      report: (parsed.report as ClipAnalysis['report']) ?? {},
      thresholds: (parsed.thresholds as Record<string, number>) ?? {},
      timeline,
      kneeSavedAsBend: knee?.bend === true,
    };

    return NextResponse.json(analysis, {
      // Written once by the pipeline and never revised.
      headers: { 'Cache-Control': 'private, max-age=86400' },
    });
  } catch (error) {
    const code = (error as { code?: number }).code;
    if (code === 404) return NextResponse.json({ error: 'No analysis for this clip.' }, { status: 404 });
    console.error('[sessions/analysis]', path, error);
    return NextResponse.json({ error: 'Could not read the analysis.' }, { status: 500 });
  }
}
