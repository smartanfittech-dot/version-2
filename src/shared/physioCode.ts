/**
 * Physiotherapist practice codes.
 *
 * A patient types this into the mobile app, or reaches it by scanning their
 * physiotherapist's QR. The document id in `join_codes` is the hyphenated
 * form - `SMA-REHAB-001` - so `canonicalPhysioCode` exists to turn whatever a
 * patient actually typed back into that id.
 *
 * Shared with the app team; see docs/MOBILE_CONTRACT.md. Version 2 workspace
 * codes (`K7Q2MX`) are a different shape and are handled by
 * `src/shared/joinCode.ts` - this module rejects them.
 */

export const PHYSIO_CODE_PREFIX = 'SMA-REHAB-';

/** Padded to three digits, then allowed to grow: 001 ... 999, 1000. */
export function formatPhysioCode(n: number): string {
  return `${PHYSIO_CODE_PREFIX}${String(n).padStart(3, '0')}`;
}

/** Uppercase and strip spacing, so "sma rehab 001" and "SMAREHAB001" match. */
export function normalisePhysioCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, '');
}

/* Bounded rather than open-ended: a string of more digits than any code we
   will ever issue is not a typo to be rescued, it is junk input. */
const PATTERN = /^SMAREHAB(\d{1,9})$/;

/**
 * The `join_codes` document id for whatever the patient typed, or null.
 *
 * `Number()` then `padStart` collapses 1, 01, 001 and 0001 onto the same id,
 * so a dropped leading zero still finds the right physiotherapist.
 */
export function canonicalPhysioCode(input: string): string | null {
  const match = PATTERN.exec(normalisePhysioCode(input));
  if (!match) return null;
  return formatPhysioCode(Number(match[1]));
}

export function isPhysioCode(input: string): boolean {
  return canonicalPhysioCode(input) !== null;
}

/** The number in an issued code ("SMA-REHAB-007" -> 7), or null for anything else. */
export function physioCodeNumber(code: string): number | null {
  const match = PATTERN.exec(normalisePhysioCode(code));
  return match ? Number(match[1]) : null;
}

/**
 * The number to issue next: the counter's, moved past every code already in
 * use. `taken` is every code on record - each physio's `join_code` and each
 * `join_codes` document - because either alone can be out of step (a code set
 * by hand on a physio, a counter reset, a record copied between projects), and
 * a code two physios share sends one's patients to the other.
 */
export function nextFreePhysioNumber(counterNext: number, taken: Iterable<string>): number {
  const used = new Set<number>();
  for (const code of taken) {
    const n = physioCodeNumber(code);
    if (n !== null) used.add(n);
  }
  let next = Number.isInteger(counterNext) && counterNext >= 1 ? counterNext : 1;
  // Never below the highest code issued, so numbers only ever go up.
  for (const n of used) if (n >= next) next = n + 1;
  return next;
}
