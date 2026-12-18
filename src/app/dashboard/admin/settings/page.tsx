import { SettingsView } from '@/components/dashboard/views/account';
import { getCurrentUser } from '@/lib/auth/session';
import { getSettingsProfile } from '@/lib/data/dashboard';

export default async function Page() {
  const user = await getCurrentUser();
  // The proxy already turned away anyone without a session; this is the
  // server-side confirmation of who they actually are.
  if (!user) return null;

  return (
    <SettingsView
      role="doctor"
      profile={await getSettingsProfile(user.uid, user.email, user.role)}
    />
  );
}
