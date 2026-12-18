/**
 * Messaging Page
 *
 * Enhanced messaging interface with rich media and patient feedback.
 */

import { requireRole } from '@/lib/data/scope';
import MessagingView from '@/components/messaging/MessagingView';
import { initializePatientChannels } from './message-actions';
import { syncPhysioMessages } from '@/lib/messaging/mirror';

export default async function MessagingPage({ searchParams }: { searchParams: Promise<{ patient?: string }> }) {
  const user = await requireRole('doctor', 'physio');

  // Initialize channels for all patients on first load
  // This ensures the messaging interface shows all patients even before messages are sent
  await initializePatientChannels(user.uid);
  // Messages patients sent from the phone while no dashboard was open: copy
  // them into this inbox before it renders (lib/messaging/mirror). A failure
  // only means they arrive a moment later, through the live stream.
  await syncPhysioMessages(user.uid).catch((error) => console.error('[messaging] catch-up failed', error));
  const { patient } = await searchParams;

  return <MessagingView userId={user.uid} userName={user.name || 'User'} role="physio" initialPatientUid={patient} />;
}
