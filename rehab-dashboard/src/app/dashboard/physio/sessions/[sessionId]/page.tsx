/**
 * Session Detail Page
 *
 * View and annotate session videos with pose overlay and metrics.
 */

import { redirect } from 'next/navigation';
import { requireRole } from '@/lib/data/scope';
import { adminDb } from '@/lib/firebase/admin';
import SessionDetailView from '@/components/sessions/SessionDetailView';

interface PageProps {
  params: {
    sessionId: string;
  };
}

export default async function SessionDetailPage({ params }: PageProps) {
  const user = await requireRole('doctor', 'physio');

  const { sessionId } = params;

  // Fetch session data
  const sessionDoc = await adminDb.collection('gym_sessions').doc(sessionId).get();
  if (!sessionDoc.exists) {
    redirect('/dashboard/physio/sessions');
  }

  const sessionData = sessionDoc.data();
  const patientId = sessionData?.patient_uid || sessionData?.patientId;

  // Fetch patient data
  let patientName = 'Patient';
  if (patientId) {
    const patientDoc = await adminDb.collection('users').doc(patientId).get();
    if (patientDoc.exists) {
      patientName = patientDoc.data()?.name || 'Patient';
    }
  }

  return (
    <SessionDetailView
      sessionId={sessionId}
      sessionData={sessionData}
      patientId={patientId}
      patientName={patientName}
    />
  );
}
