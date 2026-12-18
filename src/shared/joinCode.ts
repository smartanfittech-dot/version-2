/**
 * Workspace join codes.
 *
 * A patient types this into the mobile app to reach their physiotherapist, so
 * the alphabet excludes every character that is misread when spoken aloud or
 * written down: 0/O, 1/I/L, and the digits 0 and 1 entirely.
 *
 * Shared with the app team - see docs/MOBILE_CONTRACT.md. The app uppercases
 * input and rejects characters outside this alphabet as the patient types.
 *
 * This module describes the WORKSPACE code only. Physiotherapist practice
 * codes (`SMA-REHAB-001`) are a different shape - see
 * `src/shared/physioCode.ts`. Both are ids in the same `join_codes`
 * collection, and `lookupCodeForLanding` tries both.
 */

export const JOIN_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const JOIN_CODE_LENGTH = 6;

const PATTERN = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);

/** Uppercase and strip spacing, so "k7q2 mx" and "K7Q2MX" are the same code. */
export function normaliseJoinCode(input: string): string {
  return input.trim().toUpperCase().replace(/[\s-]/g, '');
}

export function isValidJoinCode(input: string): boolean {
  return PATTERN.test(normaliseJoinCode(input));
}
