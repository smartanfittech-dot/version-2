/**
 * Phone one-time-code verification in the browser, for someone OTHER than the
 * signed-in dashboard user (a patient being added, or joining Reminder).
 *
 * Runs on a SECOND Firebase app instance with in-memory persistence, so it
 * never touches the dashboard session. What comes out is the verified
 * person's ID token, which the server checks (`verifyIdToken`) for the phone
 * number and uid.
 */

'use client';

import { useEffect, useRef } from 'react';
import { getApps, initializeApp } from 'firebase/app';
import {
  RecaptchaVerifier,
  getAuth,
  initializeAuth,
  inMemoryPersistence,
  signInWithPhoneNumber,
  signOut,
  type Auth,
  type ConfirmationResult,
} from 'firebase/auth';
import { firebaseConfig } from '@/lib/firebase/client';

const OTP_APP = 'patient-otp';

/** The verification auth, separate from the dashboard user's. */
export function otpAuth(): Auth {
  const existing = getApps().find((a) => a.name === OTP_APP);
  if (existing) return getAuth(existing);
  return initializeAuth(initializeApp(firebaseConfig, OTP_APP), { persistence: inMemoryPersistence });
}

/** A readable message for a Firebase phone-auth error, with its code in brackets. */
export function authMessage(error: unknown): string {
  const code = (error as { code?: string })?.code ?? '';
  console.error('[phone-otp] phone verification failed', error);
  const text = authText(code);
  return code ? `${text} (${code})` : text;
}

function authText(code: string): string {
  switch (code) {
    case 'auth/invalid-phone-number':
      return 'That phone number is not valid.';
    case 'auth/invalid-verification-code':
      return 'That code is not right. Check it and try again.';
    case 'auth/code-expired':
      return 'That code has expired. Send a new one.';
    case 'auth/too-many-requests':
    case 'auth/quota-exceeded':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Phone verification is not enabled for this project.';
    case 'auth/billing-not-enabled':
      return 'SMS needs the Firebase Blaze (billing) plan. Use a test number until it is enabled.';
    case 'auth/invalid-app-credential':
    case 'auth/captcha-check-failed':
      return 'The reCAPTCHA check failed. Reload the page and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorised for Firebase sign-in.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    default:
      return 'Could not verify the number. Please try again.';
  }
}

/**
 * One invisible reCAPTCHA for the life of the component, rendered into the
 * element with id `recaptchaId` (keep it mounted across steps) and reset - not
 * rebuilt - after a failure. Both calls throw Firebase errors; pass them to
 * `authMessage`.
 */
export function usePhoneOtp(recaptchaId: string) {
  const verifier = useRef<RecaptchaVerifier | null>(null);
  const widgetId = useRef<number | null>(null);
  const confirmation = useRef<ConfirmationResult | null>(null);

  useEffect(() => {
    const host = document.getElementById(recaptchaId);
    if (!host) return;
    // A child element keeps a Strict Mode remount from rendering twice into one node.
    const el = document.createElement('div');
    host.appendChild(el);
    const v = new RecaptchaVerifier(otpAuth(), el, { size: 'invisible' });
    verifier.current = v;
    v.render()
      .then((id) => {
        widgetId.current = id;
      })
      .catch((e) => console.error('[phone-otp] reCAPTCHA did not load', e));
    return () => {
      v.clear();
      el.remove();
      if (verifier.current === v) verifier.current = null;
      widgetId.current = null;
    };
  }, [recaptchaId]);

  const reset = () => {
    const g = (window as { grecaptcha?: { reset: (id?: number) => void } }).grecaptcha;
    if (g && widgetId.current !== null) g.reset(widgetId.current);
  };

  /** Text a code to `phone` (E.164). */
  const send = async (phone: string) => {
    try {
      if (!verifier.current) throw new Error('reCAPTCHA not ready');
      confirmation.current = await signInWithPhoneNumber(otpAuth(), phone, verifier.current);
    } catch (e) {
      reset();
      throw e;
    }
  };

  /** Check the 6-digit code; resolves to the verified person's ID token. */
  const confirm = async (code: string): Promise<string> => {
    if (!confirmation.current) throw new Error('Send a code first');
    const credential = await confirmation.current.confirm(code);
    const token = await credential.user.getIdToken();
    await signOut(otpAuth());
    return token;
  };

  return { send, confirm };
}
