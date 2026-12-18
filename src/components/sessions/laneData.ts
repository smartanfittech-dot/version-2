/**
 * Timeline lanes
 *
 * The viewer's transport track shows, per protocol tier, which frames broke a
 * check — so a reviewer can see at a glance whether the faults cluster in one
 * rep or run through the whole clip.
 *
 * The pipeline writes one `{key}_violated` column per check into
 * `graphs/timeline.csv`, and names each check's tier in `summary.constraints`.
 * Joining the two gives a boolean per frame per tier. Kept pure and separate
 * from the canvas so it can be tested without a DOM.
 */

import type { ClipAnalysis } from '@/lib/sessions/analysis';

export type Tier = 'need' | 'good' | 'extra';

/** Drawn worst-first, matching the order the panel lists findings in. */
export const TIERS: Tier[] = ['need', 'good', 'extra'];

export const TIER_META: Record<Tier, { label: string; token: string }> = {
  need: { label: 'Must correct', token: '--critical' },
  good: { label: 'Monitor', token: '--caution' },
  extra: { label: 'Additional', token: '--note' },
};

export interface Lanes {
  frameCount: number;
  /** One boolean per frame per tier: did any check of that tier fail here. */
  lanes: Record<Tier, boolean[]>;
  /** False when the clip carries no per-frame violations to draw at all. */
  hasData: boolean;
}

const empty = (): Lanes => ({
  frameCount: 0,
  lanes: { need: [], good: [], extra: [] },
  hasData: false,
});

/**
 * Per-tier violation flags for every frame of the clip.
 *
 * A check whose column is missing from the timeline is skipped rather than
 * treated as clean — the pipeline omits columns for checks it never evaluated,
 * and inventing zeroes for them would read as "passed".
 */
export function laneData(analysis: ClipAnalysis | null): Lanes {
  const timeline = analysis?.timeline;
  if (!timeline) return empty();

  const frameCount = timeline.frame?.length ?? analysis?.frameCount ?? 0;
  if (!frameCount) return empty();

  const checks = analysis?.summary?.constraints ?? [];
  const out = empty();
  out.frameCount = frameCount;

  for (const tier of TIERS) {
    const flags = new Array<boolean>(frameCount).fill(false);
    let touched = false;

    for (const check of checks) {
      if (check.tier !== tier) continue;
      const column = timeline[`${check.key}_violated`];
      if (!Array.isArray(column)) continue;
      touched = true;
      const n = Math.min(frameCount, column.length);
      for (let i = 0; i < n; i++) if (column[i]) flags[i] = true;
    }

    out.lanes[tier] = flags;
    if (touched) out.hasData = true;
  }

  return out;
}

/**
 * The flagged frames of a lane as [start, end) runs, so the canvas fills a few
 * rectangles rather than one per frame.
 */
export function runsOf(flags: boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  let start = -1;

  for (let i = 0; i < flags.length; i++) {
    if (flags[i]) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  }
  if (start >= 0) runs.push([start, flags.length]);

  return runs;
}
