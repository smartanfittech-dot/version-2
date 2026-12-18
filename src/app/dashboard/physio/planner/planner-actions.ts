/**
 * Program Planner Server Actions
 *
 * Server actions for saving programs, templates, and notifying patients.
 */

'use server';

import { adminDb } from '@/lib/firebase/admin';
import { Timestamp } from 'firebase-admin/firestore';
import type { PatientProgram, ProgramTemplate } from '@/types/planner';
import { createProgramChangeNotification } from '@/lib/notifications/create';

const PATIENT_PROGRAMS_COLLECTION = 'patient_programs';
const PROGRAM_TEMPLATES_COLLECTION = 'program_templates';
const CHANNELS_COLLECTION = 'channels';

interface DayProgram {
  date: string;
  dayOfWeek: string;
  exercises: {
    id: string;
    name: string;
    sets: number;
    reps: number;
    duration_sec?: number;
    notes?: string;
  }[];
}

/**
 * Save program for patient
 */
export async function saveProgramDay(
  patientId: string,
  physioId: string,
  workspaceId: string,
  date: string,
  exercises: Array<{
    exercise_id: string;
    name: string;
    sets: number;
    reps: number;
    duration_sec?: number;
    notes?: string;
  }>
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Get Monday of the week
    const dateObj = new Date(date);
    const dayOfWeek = dateObj.getDay();
    const diff = dateObj.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
    const monday = new Date(dateObj.setDate(diff));
    const weekStart = monday.toISOString().split('T')[0];

    const programId = `${patientId}_${weekStart}`;
    const programRef = adminDb
      .collection(PATIENT_PROGRAMS_COLLECTION)
      .doc(programId);

    const programDoc = await programRef.get();

    if (programDoc.exists) {
      // Update existing program
      const data = programDoc.data() as PatientProgram;
      const dailyPrograms = data.daily_programs.map((day) =>
        day.date === date
          ? {
              ...day,
              exercises: exercises.map((ex) => ({
                exercise_id: ex.exercise_id,
                name: ex.name,
                sets: ex.sets,
                reps: ex.reps,
                duration_sec: ex.duration_sec,
                notes: ex.notes,
              })),
            }
          : day
      );

      await programRef.update({
        daily_programs: dailyPrograms,
        updated_at: Timestamp.now() as any,
      });
    } else {
      // Create new program
      const newProgram: Omit<PatientProgram, 'id'> = {
        patient_id: patientId,
        physio_id: physioId,
        workspace_id: workspaceId,
        week_start: weekStart,
        daily_programs: [
          {
            date,
            day_of_week: getDayOfWeekName(dateObj),
            exercises: exercises.map((ex) => ({
              exercise_id: ex.exercise_id,
              name: ex.name,
              sets: ex.sets,
              reps: ex.reps,
              duration_sec: ex.duration_sec,
              notes: ex.notes,
            })),
          },
        ],
        created_at: Timestamp.now() as any,
        updated_at: Timestamp.now() as any,
      };

      await programRef.set(newProgram);
    }

    return { ok: true };
  } catch (error) {
    console.error('Error saving program day:', error);
    return { ok: false, error: 'Failed to save program' };
  }
}

/**
 * Save as template
 */
export async function saveAsTemplate(
  name: string,
  description: string | undefined,
  weekProgram: DayProgram[],
  physioId: string,
  workspaceId: string
): Promise<{ ok: boolean; templateId?: string; error?: string }> {
  try {
    const templateRef = adminDb.collection(PROGRAM_TEMPLATES_COLLECTION).doc();

    const template: Omit<ProgramTemplate, 'id'> = {
      name,
      description,
      created_by: physioId,
      workspace_id: workspaceId,
      weekly_program: weekProgram.map((day, index) => ({
        day_of_week: index,
        exercises: day.exercises.map((ex) => ({
          exercise_id: ex.id,
          sets: ex.sets,
          reps: ex.reps,
          duration_sec: ex.duration_sec,
          notes: ex.notes,
        })),
      })),
      tags: [],
      usage_count: 0,
      created_at: Timestamp.now() as any,
      updated_at: Timestamp.now() as any,
    };

    await templateRef.set(template);

    return { ok: true, templateId: templateRef.id };
  } catch (error) {
    console.error('Error saving template:', error);
    return { ok: false, error: 'Failed to save template' };
  }
}

/**
 * Notify patient of plan change
 */
export async function notifyPatientOfPlanChange(
  patientId: string,
  physioId: string,
  weekProgram: DayProgram[],
  customMessage?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    // Get patient data
    const patientDoc = await adminDb.collection('users').doc(patientId).get();
    if (!patientDoc.exists) {
      return { ok: false, error: 'Patient not found' };
    }

    const patientData = patientDoc.data();
    const patientName = patientData?.name || 'Patient';

    // Count total exercises
    const totalExercises = weekProgram.reduce(
      (sum, day) => sum + day.exercises.length,
      0
    );

    // Create notification
    await createProgramChangeNotification(
      patientId,
      'patient',
      physioId,
      totalExercises,
      customMessage
    );

    // Send message in channel
    const channelsSnapshot = await adminDb
      .collection(CHANNELS_COLLECTION)
      .where('participant_uids', 'array-contains', patientId)
      .limit(1)
      .get();

    if (!channelsSnapshot.empty) {
      const channelId = channelsSnapshot.docs[0].id;
      const messageRef = adminDb
        .collection(CHANNELS_COLLECTION)
        .doc(channelId)
        .collection('messages')
        .doc();

      const messageContent =
        customMessage ||
        `Your exercise program has been updated with ${totalExercises} exercises for the week.`;

      await messageRef.set({
        sender_uid: physioId,
        sender_name: 'Your Physiotherapist',
        content: messageContent,
        attachments: [],
        reply_count: 0,
        read: false,
        created_at: Timestamp.now() as any,
      });

      // Update channel
      await adminDb
        .collection(CHANNELS_COLLECTION)
        .doc(channelId)
        .update({
          last_message: messageContent,
          last_message_at: Timestamp.now() as any,
          last_message_sender: 'Your Physiotherapist',
        });
    }

    // Update program with notification timestamp
    const monday = getMonday(new Date());
    const weekStart = monday.toISOString().split('T')[0];
    const programId = `${patientId}_${weekStart}`;

    await adminDb
      .collection(PATIENT_PROGRAMS_COLLECTION)
      .doc(programId)
      .update({
        notified_at: Timestamp.now() as any,
      });

    return { ok: true };
  } catch (error) {
    console.error('Error notifying patient:', error);
    return { ok: false, error: 'Failed to notify patient' };
  }
}

/**
 * Get program suggestions for patient
 */
export async function getSuggestedChanges(
  patientId: string
): Promise<{ ok: boolean; suggestions?: any[]; error?: string }> {
  try {
    // This would integrate with lib/planner/suggestions.ts
    // For now, return empty array
    const suggestions: any[] = [];

    return { ok: true, suggestions };
  } catch (error) {
    console.error('Error getting suggestions:', error);
    return { ok: false, error: 'Failed to get suggestions' };
  }
}

/**
 * Get patient program for week
 */
export async function getPatientProgram(
  patientId: string,
  weekStart: string
): Promise<{ ok: boolean; data?: PatientProgram; error?: string }> {
  try {
    const programId = `${patientId}_${weekStart}`;
    const programDoc = await adminDb
      .collection(PATIENT_PROGRAMS_COLLECTION)
      .doc(programId)
      .get();

    if (!programDoc.exists) {
      return { ok: true, data: undefined };
    }

    const data = {
      id: programDoc.id,
      ...programDoc.data(),
    } as PatientProgram;

    return { ok: true, data };
  } catch (error) {
    console.error('Error getting patient program:', error);
    return { ok: false, error: 'Failed to get program' };
  }
}

/**
 * Get program templates
 */
export async function getProgramTemplates(
  workspaceId: string
): Promise<{ ok: boolean; data?: ProgramTemplate[]; error?: string }> {
  try {
    const templatesSnapshot = await adminDb
      .collection(PROGRAM_TEMPLATES_COLLECTION)
      .where('workspace_id', '==', workspaceId)
      .orderBy('usage_count', 'desc')
      .get();

    const templates = templatesSnapshot.docs.map((doc) => ({
      id: doc.id,
      ...doc.data(),
    })) as ProgramTemplate[];

    return { ok: true, data: templates };
  } catch (error) {
    console.error('Error getting templates:', error);
    return { ok: false, error: 'Failed to get templates' };
  }
}

/**
 * Helper: Get day of week name
 */
function getDayOfWeekName(date: Date): string {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[date.getDay()];
}

/**
 * Helper: Get Monday of current week
 */
function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}
