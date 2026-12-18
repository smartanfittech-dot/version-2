/**
 * Where the mobile app lives.
 *
 * PLACEHOLDERS. The scheme and the two store URLs are the app team's to
 * supply; nothing in this repo can know them. Set them in the environment and
 * this file needs no edit:
 *
 *   NEXT_PUBLIC_APP_SCHEME=smartanrehab
 *   NEXT_PUBLIC_IOS_APP_URL=https://apps.apple.com/app/id...
 *   NEXT_PUBLIC_ANDROID_APP_URL=https://play.google.com/store/apps/details?id=...
 *
 * A store URL left empty simply hides its button, so the landing page is
 * correct - not broken - until they arrive.
 */

export const APP_SCHEME = process.env.NEXT_PUBLIC_APP_SCHEME?.trim() || 'smartanrehab';
export const IOS_APP_URL = process.env.NEXT_PUBLIC_IOS_APP_URL?.trim() || '';
export const ANDROID_APP_URL = process.env.NEXT_PUBLIC_ANDROID_APP_URL?.trim() || '';

/** Deep link that opens the app with the code already filled in. */
export function appJoinLink(code: string): string {
  return `${APP_SCHEME}://join?code=${encodeURIComponent(code)}`;
}

/**
 * Is this origin one we are willing to print on a clinic wall?
 *
 * `appUrl()` falls back to `http://localhost:3000`, and the repo's own .env
 * sets exactly that. A physio can download the QR PNG, print it, mount it by
 * the door, and every patient who scans it reaches their own phone. A bad
 * link in an email is a single failed click; a bad link in a printed QR is
 * durable and nobody can tell by looking that it is wrong.
 *
 * `*.vercel.app` is refused for the same reason and is worse: `VERCEL_URL` is
 * a per-deploy hostname, so a QR printed from a preview dies at the next
 * deploy rather than never having worked.
 *
 * `allowPreviewHosts` lifts only that last rule, for a project that is
 * deployed but has no custom domain yet: without it there is no way to
 * exercise the QR and share flows at all before a domain exists. It is opt-in
 * per environment rather than a default, because the printed-QR hazard is
 * real - it is a testing affordance, not a blessing on the hostname. A
 * loopback address stays refused either way; no flag makes it right.
 *
 * An unparseable origin is refused too - whatever it is, it is not a public
 * address we can vouch for.
 */
/**
 * Reading of `ALLOW_PREVIEW_ORIGIN`, the opt-in behind `allowPreviewHosts`.
 *
 * Takes the raw value rather than reading `process.env` itself so the parsing
 * is testable without mutating the environment, and so the one place that
 * names the variable is the call site.
 */
export function previewOriginsAllowed(raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase();
  return value === '1' || value === 'true';
}

export function isPublishableOrigin(
  origin: string,
  { allowPreviewHosts = false }: { allowPreviewHosts?: boolean } = {},
): boolean {
  let host: string;
  try {
    host = new URL(origin).hostname.toLowerCase();
  } catch {
    return false;
  }

  if (!host) return false;
  if (host === 'localhost' || host.endsWith('.localhost')) return false;
  if (host === '127.0.0.1' || host === '0.0.0.0' || host === '[::1]' || host === '::1') {
    return false;
  }
  if (!allowPreviewHosts && host.endsWith('.vercel.app')) return false;

  return true;
}
