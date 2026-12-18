/**
 * Forgot Password Page
 *
 * Linked from SignInForm's "Forgot password?" - previously a dead link, this
 * page (and the account's own `/reset-password` entry) did not exist.
 */

import ForgotPasswordForm from '@/components/auth/ForgotPasswordForm';

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
