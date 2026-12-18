/**
 * Smartan Rehab - transactional email through Resend.
 *
 * This calls Resend's REST API with fetch rather than pulling in the
 * `resend` package. The package is a thin wrapper over the same endpoint,
 * and this project has already been bitten once on Vercel by a transitive
 * ESM-only dependency inside a mail/JWT library - a dependency we do not add
 * cannot break the build.
 *
 * Configuration lives in four variables:
 *
 *   RESEND_API_KEY     - API key with send access
 *   RESEND_FROM_EMAIL  - a sender on a domain verified with Resend
 *   RESEND_FROM_NAME   - display name, defaults to "Smartan Rehab"
 *   APP_URL            - absolute base for links inside the email
 */

import 'server-only';

export class EmailError extends Error {}

const ENDPOINT = 'https://api.resend.com/emails';

export interface Message {
  to: string;
  subject: string;
  text: string;
  html: string;
}

/**
 * The app's own base URL, without a trailing slash.
 *
 * An invitation link has to be absolute - it is opened from a mail client,
 * which has no notion of the site it came from. Vercel sets VERCEL_URL on
 * every deployment, so a preview deploy still produces a working link when
 * APP_URL has not been set explicitly.
 */
export function appUrl(): string {
  const explicit = process.env.APP_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const vercel = process.env.VERCEL_URL?.trim();
  if (vercel) return `https://${vercel.replace(/\/+$/, '')}`;

  return 'http://localhost:3000';
}

/** True when email can actually be sent, so callers can degrade gracefully. */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim());
}

/**
 * Send one message.
 *
 * Throws EmailError with Resend's own explanation rather than a bare status
 * code: the two failures that actually happen in practice - an unverified
 * sending domain and a key without send access - are indistinguishable
 * without the body.
 */
export async function sendEmail({ to, subject, text, html }: Message): Promise<void> {
  const key = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const name = process.env.RESEND_FROM_NAME?.trim() || 'Smartan Rehab';

  if (!key) throw new EmailError('RESEND_API_KEY is not set, so no email could be sent.');
  if (!from) throw new EmailError('RESEND_FROM_EMAIL is not set, so no email could be sent.');

  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `${name} <${from}>`,
        to: [to],
        subject,
        text,
        html,
      }),
    });
  } catch (error) {
    throw new EmailError(`Could not reach Resend: ${(error as Error).message}`);
  }

  if (response.ok) return;

  const detail = await response.text().catch(() => '');
  let reason = detail;
  try {
    const parsed = JSON.parse(detail) as { message?: string };
    reason = parsed.message || detail;
  } catch {
    // Not JSON; the raw body is the best explanation available.
  }

  if (response.status === 401 || response.status === 403) {
    throw new EmailError(
      `Resend rejected the request (${response.status}). Check that RESEND_API_KEY has ` +
        `send access and that "${from}" is on a domain verified with Resend. ${reason}`
    );
  }

  throw new EmailError(`Resend returned ${response.status}: ${reason}`);
}
