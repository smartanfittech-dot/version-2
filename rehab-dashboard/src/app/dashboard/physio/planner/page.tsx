/**
 * Visual Program Planner Page
 *
 * Drag-and-drop weekly exercise planner with AI suggestions.
 */

import { requireRole } from '@/lib/data/scope';
import { adminDb } from '@/lib/firebase/admin';
import PlannerView from '@/components/planner/PlannerView';
import { getSuggestedChanges } from './planner-actions';

interface PageProps {
  searchParams: {
    patientId?: string;
  };
}

export default async function PlannerPage({ searchParams }: PageProps) {
  const user = await requireRole('doctor', 'physio');

  const { patientId } = searchParams;

  // Fetch exercises library
  const exercisesSnapshot = await adminDb
    .collection('rehab_workouts')
    .limit(100)
    .get();

  const exercises = exercisesSnapshot.docs.map((doc) => ({
    id: doc.id,
    ...doc.data(),
  }));

  // Fetch patient data and suggestions if patientId provided
  let patientData = null;
  let suggestions = [];

  if (patientId) {
    const patientDoc = await adminDb.collection('users').doc(patientId).get();
    if (patientDoc.exists) {
      patientData = {
        id: patientDoc.id,
        name: patientDoc.data()?.name || 'Patient',
      };

      // Get suggestions for this patient
      const suggestionsResult = await getSuggestedChanges(patientId);
      if (suggestionsResult.ok && suggestionsResult.suggestions) {
        suggestions = suggestionsResult.suggestions;
      }
    }
  }

  return (
    <PlannerView
      physioId={user.uid}
      patient={patientData}
      exercises={exercises as any}
      initialSuggestions={suggestions}
    />
  );
}
