/**
 * Smartan Rehab - how an exercise is prescribed
 *
 * A prescribed exercise is always a number of sets. What fills a set is the
 * physiotherapist's choice: counted reps, a held time, or both - sets of reps
 * with each rep held for the time. Isometrics are the reason for the third
 * case: "3 x 10, hold 30s" is one prescription, not two.
 *
 * Programs written before this stored neither flag, so a row with nothing set
 * reads as counted reps - which is what every one of them was. `readMeasure`
 * is the only place that decision lives, so the planner, the modal and the
 * server snapshot cannot drift apart on it.
 *
 * No `server-only` here on purpose: the planner is a client component and the
 * program writer is a server module, and both need exactly this logic.
 */

/** The part of a prescribed row that says how it is measured. */
export interface Measure {
  useReps: boolean;
  useTime: boolean;
}

/** A prescribed row, as much of one as the helpers below need. */
export interface Prescribed extends Partial<Measure> {
  sets?: number;
  reps?: number;
  /** Seconds to hold; null when the row is not timed. */
  timeLimit?: number | null;
}

export const DEFAULT_HOLD_SECONDS = 30;

/**
 * Which measures a row uses.
 *
 * Neither flag set means a legacy row, which was always counted reps. Both
 * flags explicitly false is not a prescription at all, so that falls back to
 * reps rather than rendering a row with no numbers on it.
 */
export function readMeasure(row: Prescribed | null | undefined): Measure {
  const useTime = !!row?.useTime;
  const useReps = row?.useReps === undefined ? !useTime : !!row.useReps;
  return useReps || useTime ? { useReps, useTime } : { useReps: true, useTime: false };
}

/** Seconds -> `mm:ss`, the form the physiotherapist types. */
export function formatMMSS(seconds: number): string {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** `mm:ss` or a bare count of seconds -> seconds. */
export function parseTimeToSeconds(value: string): number {
  const s = String(value ?? '').trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const [m, sec] = s.split(':');
    return (parseInt(m, 10) || 0) * 60 + (parseInt(sec, 10) || 0);
  }
  return parseInt(s, 10) || 0;
}

/**
 * Live mask while typing: digits fill mm:ss from the right, so "3" becomes
 * 00:03, "30" 00:30, "130" 01:30. Typing into a pre-filled mm:ss field is
 * otherwise fiddly enough that people give up and retype the whole thing.
 */
export function maskMMSS(raw: string): string {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(-4);
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  const sec = padded.slice(-2);
  const min = padded.slice(0, -2);
  return `${min.padStart(2, '0')}:${sec}`;
}

/** A hold reads better as "30s" than "00:30" where space is tight. */
export function formatShort(seconds: number): string {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return s < 60 ? `${s}s` : formatMMSS(s);
}

/**
 * The one-line prescription on a day card: `3x10`, `3x00:30`, or
 * `3x10 · 30s hold` when both measures are asked for.
 */
export function describePrescription(row: Prescribed): string {
  const { useReps, useTime } = readMeasure(row);
  const sets = row.sets ?? 3;
  const hold = row.timeLimit ?? DEFAULT_HOLD_SECONDS;
  if (useReps && useTime) return `${sets}x${row.reps ?? 10} · ${formatShort(hold)} hold`;
  if (useTime) return `${sets}x${formatMMSS(hold)}`;
  return `${sets}x${row.reps ?? 10}`;
}
