import type { Timestamp } from 'firebase-admin/firestore';

/**
 * Appointment types matching the PDF color coding:
 * - first_assessment: Blue
 * - general_assessment: Green
 * - session: Teal
 * - review: Purple
 * - video: Orange
 */
export type AppointmentType = 'first_assessment' | 'general_assessment' | 'session' | 'review' | 'video';

/**
 * Appointment status lifecycle:
 * - scheduled: Created but not confirmed by patient
 * - confirmed: Patient acknowledged
 * - completed: Session finished
 * - cancelled: Cancelled before start time
 * - missed: Patient didn't attend (no-show)
 */
export type AppointmentStatus = 'scheduled' | 'confirmed' | 'completed' | 'cancelled' | 'missed';

/**
 * Recurrence types for recurring appointments
 */
export type RecurrenceType = 'once' | 'weekly' | '3x_week' | 'custom';

/**
 * Recurrence configuration
 */
export interface Recurrence {
  type: RecurrenceType;
  endDate: string | null; // YYYY-MM-DD when series ends (null = indefinite)
  daysOfWeek?: number[]; // [1,3,5] for Mon/Wed/Fri (custom only), 1=Mon, 7=Sun
}

/**
 * Complete appointment document stored in Firestore
 */
export interface Appointment {
  // Identity
  id: string; // Auto-generated Firestore document ID

  /** The same id, stored on the document so a collection-group query can find it. */
  appointmentId?: string;

  // Core appointment data
  patientUid: string; // Patient's user ID
  doctorUid: string; // Doctor managing this patient
  physioUid: string | null; // Assigned physiotherapist (null if doctor-only)

  // Scheduling
  date: string; // YYYY-MM-DD (local time, no timezone shift)
  startTime: string; // HH:MM in 24-hour format (e.g., "09:30")
  durationMinutes: number; // 15, 30, 45, 60, 90, 120

  // Appointment details
  type: AppointmentType;
  status: AppointmentStatus;
  noteForPatient: string; // Instructions or information for patient

  // Recurring series
  seriesId: string | null; // Same ID for all appointments in a series
  recurrence: Recurrence | null; // null for one-time appointments

  // Notifications
  notifyPatient: boolean; // Whether to send app notifications
  notificationsSent: {
    '24hr': boolean; // 24-hour reminder sent
    '2hr': boolean; // 2-hour reminder sent
    'missed': boolean; // Missed appointment notification sent
  };

  // Metadata
  createdAt: Timestamp;
  createdBy: string; // UID of doctor/physio who created it
  updatedAt: Timestamp;
  cancelledAt: Timestamp | null;
  cancelledBy: string | null;
  cancellationReason: string | null;
}

/**
 * Serialized appointment for passing from Server to Client Components.
 * Timestamps are converted to ISO strings for React serialization.
 */
export interface SerializedAppointment extends Omit<Appointment, 'createdAt' | 'updatedAt' | 'cancelledAt'> {
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  /**
   * First and general assessments only: where the assessment form stands -
   * from users/{patientUid}/intake_forms/{appointmentId} for a first
   * assessment, or users/{patientUid}/general_assessment for a general one.
   * Null when nothing has been saved yet; absent for other types.
   */
  assessmentStatus?: AssessmentFormStatus | null;
}

export type AssessmentFormStatus = 'draft' | 'completed';

/** How an assessment's form status reads on the calendar. */
export function assessmentFormLabel(status: AssessmentFormStatus | null | undefined): string {
  if (status === 'completed') return 'Completed';
  if (status === 'draft') return 'Draft saved';
  return 'Not started';
}

/**
 * Draft appointment for creation (before Firestore write)
 */
export interface AppointmentDraft {
  patientUid: string;
  doctorUid: string;
  physioUid: string | null;
  date: string;
  startTime: string;
  durationMinutes: number;
  type: AppointmentType;
  noteForPatient: string;
  recurrence: Recurrence | null;
  notifyPatient: boolean;
}

/**
 * Notification document stored in users/{uid}/notifications
 */
export interface AppointmentNotification {
  id: string;
  type: 'appointment_reminder_24hr' | 'appointment_reminder_2hr' | 'appointment_missed' | 'appointment_scheduled' | 'appointment_cancelled' | 'appointment_rescheduled';
  appointmentId: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: Timestamp;

  // Appointment snapshot for quick display
  appointmentDate: string;
  appointmentTime: string;
  appointmentType: AppointmentType;
  practitionerName: string;
}

/**
 * Custom error for appointment operations
 */
export class AppointmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AppointmentError';
  }
}

/**
 * Result type for appointment creation (may create multiple for recurring)
 */
export interface CreateAppointmentResult {
  count: number; // Number of appointments created
  firstId: string; // ID of the first appointment
  seriesId: string | null; // Series ID if recurring
}

/**
 * Scope for querying appointments (doctor or physio)
 */
export interface AppointmentScope {
  doctorUid?: string;
  physioUid?: string;
}

/**
 * Patient without next visit
 */
export interface PatientWithoutNextVisit {
  uid: string;
  name: string;
  lastVisit: string | null; // YYYY-MM-DD or null if never visited
}

/**
 * Appointment type display labels
 */
export const APPOINTMENT_TYPE_LABELS: Record<AppointmentType, string> = {
  first_assessment: 'First assessment',
  general_assessment: 'General assessment',
  session: 'Session',
  review: 'Review',
  video: 'Video check-in',
};

/**
 * Appointment type colours, from the Smartan Rehab wireflow: `solid` fills a
 * calendar block (white text on it), `soft` tints a chip or dot background,
 * `text` is the type colour on white.
 */
export const APPOINTMENT_TYPE_COLORS: Record<AppointmentType, { solid: string; soft: string; text: string }> = {
  session: { solid: '#0F8A73', soft: '#E3F3EF', text: '#0B6B5A' },
  first_assessment: { solid: '#2F78C4', soft: '#E7F0FB', text: '#2A6FBF' },
  general_assessment: { solid: '#1D8A4A', soft: '#E6F6EC', text: '#1D8A4A' },
  review: { solid: '#6D44C9', soft: '#F1EAFD', text: '#6D3FD1' },
  video: { solid: '#B7741A', soft: '#FDF1E3', text: '#B8660B' },
};

/**
 * Appointment status display labels
 */
export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  scheduled: 'Scheduled',
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
  missed: 'Missed',
};

/**
 * Duration options for appointment booking
 */
export const DURATION_OPTIONS = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1.5 hours' },
  { value: 120, label: '2 hours' },
] as const;

/**
 * Time slots for appointment booking (08:00-20:00 in 15-minute increments)
 */
export const TIME_SLOTS = Array.from({ length: 12 * 4 }, (_, i) => {
  const hour = Math.floor(i / 4) + 8; // Start at 8:00
  const min = (i % 4) * 15;
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
});

/**
 * How a visit turned out, for colouring it: still to come, done, overdue
 * with nothing recorded, missed (explicitly marked no-show) or cancelled. A
 * first assessment whose form is completed counts as done.
 */
export type AppointmentOutcome = 'completed' | 'upcoming' | 'not_completed' | 'missed' | 'cancelled';

export function appointmentOutcome(
  a: {
    date: string;
    startTime: string;
    durationMinutes: number;
    status: AppointmentStatus;
    assessmentStatus?: AssessmentFormStatus | null;
  },
  now: Date = new Date()
): AppointmentOutcome {
  if (a.status === 'completed' || a.status === 'cancelled' || a.status === 'missed') return a.status;
  if (a.assessmentStatus === 'completed') return 'completed';
  const [y, m, d] = a.date.split('-').map(Number);
  const [h, min] = a.startTime.split(':').map(Number);
  const end = new Date(y, m - 1, d, h, (min || 0) + a.durationMinutes);
  // Past its end time, still scheduled/confirmed and nobody marked it missed - overdue, not yet a no-show.
  return end.getTime() < now.getTime() ? 'not_completed' : 'upcoming';
}

/**
 * Blue still to come, green done, amber overdue, red missed; cancelled greys
 * out. `bg`/`text` are the solid accent (the legend dot, a status pill);
 * `soft`/`softText` are the pale tint a calendar block itself sits on, so the
 * grid reads as a list of light cards rather than a wall of solid colour.
 */
export const APPOINTMENT_OUTCOME_COLORS: Record<
  AppointmentOutcome,
  { bg: string; text: string; soft: string; softText: string; label: string }
> = {
  upcoming: { bg: '#2F6FEB', text: '#FFFFFF', soft: '#EAF1FD', softText: '#1D3A6E', label: 'Upcoming' },
  completed: { bg: '#1D8A4A', text: '#FFFFFF', soft: '#E7F5EC', softText: '#15592F', label: 'Completed' },
  not_completed: { bg: '#F2B53A', text: '#3A2A06', soft: '#FDF3E0', softText: '#6B4E12', label: 'Not completed' },
  missed: { bg: '#D64545', text: '#FFFFFF', soft: '#FBEAEA', softText: '#8A2525', label: 'Missed' },
  cancelled: { bg: '#B9C1BE', text: '#FFFFFF', soft: '#F1F3F2', softText: '#5B635F', label: 'Cancelled' },
};
