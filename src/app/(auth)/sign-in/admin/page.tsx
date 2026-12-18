/**
 * Admin Sign-In Page
 *
 * The admin's entry point: version 1's doctor sign-in page, with the role now
 * called "Admin". Same
 * form as /sign-in/physio with admin copy; once signed in, an admin lands on
 * /dashboard/admin, where physiotherapists are invited.
 */

import SignInForm from '@/components/auth/SignInForm';

export default function AdminSignInPage() {
  return <SignInForm />;
}
