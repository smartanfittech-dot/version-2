/**
 * Pain risk - the patient's own pain score, as a label the physio can scan.
 *
 * The app logs pain per take (`rehab_log.{take}.pain` and `.pain_score`,
 * 0-10). A session is as bad as its worst take:
 *
 *   At risk    6-10
 *   Moderate   1-5, or pain ticked without a score (reported, not rated)
 *   Good       0, or no pain reported
 *
 * Shared by the patient page and the Today page so they can never disagree.
 */

export type PainRisk = 'At risk' | 'Moderate' | 'Good';

/** The worst pain in a session: its highest score, and whether any was reported at all. */
export interface SessionPain {
  /** 0-10, the highest scored take; null when no take was scored. */
  score: number | null;
  /** True when any take ticked pain, scored or not. */
  reported: boolean;
}

export function painRisk(pain: SessionPain | null | undefined): PainRisk {
  if (!pain) return 'Good';
  if (pain.score !== null && pain.score >= 6) return 'At risk';
  if ((pain.score !== null && pain.score >= 1) || pain.reported) return 'Moderate';
  return 'Good';
}

/** The worst of a session's per-take logs. */
export function worstPain(logs: Iterable<{ pain: boolean; painScore: number | null } | null | undefined>): SessionPain {
  let score: number | null = null;
  let reported = false;
  for (const log of logs) {
    if (!log) continue;
    if (log.pain) reported = true;
    if (log.painScore !== null && Number.isFinite(log.painScore)) {
      score = score === null ? log.painScore : Math.max(score, log.painScore);
    }
  }
  return { score, reported: reported || (score !== null && score > 0) };
}

/** "Pain 10/10", "Pain reported" or "No pain", for a badge or a line of text. */
export function painText(pain: SessionPain | null | undefined): string {
  if (pain?.score != null && (pain.score > 0 || pain.reported)) return `Pain ${pain.score}/10`;
  if (pain?.reported) return 'Pain reported';
  return 'No pain';
}

/** Tailwind classes for each label: red, amber, green. */
export const PAIN_RISK_TONE: Record<PainRisk, string> = {
  'At risk': 'bg-sr-red-soft text-sr-red',
  Moderate: 'bg-sr-amber-soft text-sr-amber',
  Good: 'bg-sr-primary-soft text-sr-primary-hover',
};
