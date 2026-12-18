/**
 * Shared avatar helpers.
 *
 * `initials` already existed copy-pasted in a few dashboard components
 * (DashboardChrome, PatientsWithoutNextVisit, ...). `avatarPalette` reuses the
 * wireflow's existing soft/solid status-pill pairs (see globals.css) rather
 * than inventing a new colour language, so a contact's avatar always renders
 * in the same colour across the channel list and the message thread.
 */

/** "Arun Kumar" -> "AK". */
export function initials(name: string): string {
  return (
    name
      .split(/[\s@._-]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?'
  );
}

const AVATAR_PALETTE = [
  { bg: 'bg-sr-primary-soft', text: 'text-sr-primary' },
  { bg: 'bg-sr-blue-soft', text: 'text-sr-blue' },
  { bg: 'bg-sr-purple-soft', text: 'text-sr-purple' },
  { bg: 'bg-sr-amber-soft', text: 'text-sr-amber' },
  { bg: 'bg-sr-green-soft', text: 'text-sr-green' },
] as const;

/** A deterministic soft/solid colour pair for `seed` (a uid or name). */
export function avatarPalette(seed: string): { bg: string; text: string } {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
