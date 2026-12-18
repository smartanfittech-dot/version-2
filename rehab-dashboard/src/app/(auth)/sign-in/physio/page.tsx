/**
 * Physiotherapist Sign-In Page
 *
 * The default sign-in route; the proxy sends every signed-out visitor here.
 * Admins have their own entry point at /sign-in/admin, which renders the
 * same form with admin copy. Physios sign in with email/password only - no
 * Google option, unlike admin.
 */

import SignInForm from '@/components/auth/SignInForm';

export default function PhysioSignInPage() {
  return <SignInForm showGoogle={false} />;
}
