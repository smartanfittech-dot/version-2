'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Plus, X } from '@/components/icons';
import type { AppointmentType, SerializedAppointment } from '@/lib/appointments/schema';
import {
  APPOINTMENT_OUTCOME_COLORS,
  APPOINTMENT_TYPE_LABELS,
  appointmentOutcome,
  assessmentFormLabel,
} from '@/lib/appointments/schema';
import { PageHeader, PrimaryButton } from '../ui';
import CalendarGrid from './CalendarGrid';
import ScheduleAppointmentModal from './ScheduleAppointmentModal';
import PatientsWithoutNextVisit from './PatientsWithoutNextVisit';
import InitialAssessmentModal from '../assessments/InitialAssessmentModal';
import GeneralAssessmentModal from '../assessments/GeneralAssessmentModal';
import {
  scheduleAppointmentAction,
  updateAppointmentAction,
  cancelAppointmentAction,
  completeAppointmentAction,
  uncompleteAppointmentAction,
  getExercisesAction,
} from '@/app/dashboard/physio/calendar/actions';
import {
  loadGeneralAssessmentAction,
  uploadGeneralAssessmentDay0Action,
  generalAssessmentPainAction,
  generalAssessmentPerformanceAction,
} from '@/app/dashboard/physio/calendar/general-assessment-actions';

type ViewMode = 'day' | 'week' | 'month';

/** The legend: what each visit colour means. */
const LEGEND = (['upcoming', 'completed', 'not_completed', 'missed'] as const).map((k) => APPOINTMENT_OUTCOME_COLORS[k]);

interface PatientWithoutVisit {
  uid: string;
  name: string;
  lastVisit: string | null;
}

export interface SerializedWorkoutSession {
  id: string;
  patientUid: string;
  physioUid: string;
  date: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening';
  specificTime?: string;
  programId: string;
  exerciseCount: number;
  status: 'scheduled' | 'completed' | 'missed' | 'cancelled';
  notes?: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  missedAt: string | null;
  cancelledBy?: string;
  cancellationReason?: string;
}

interface CalendarViewProps {
  initialAppointments: SerializedAppointment[];
  workoutSessions?: SerializedWorkoutSession[];
  patients: Array<{ uid: string; name: string; doctorUid: string }>;
  patientsWithoutNextVisit: PatientWithoutVisit[];
  /** Open Schedule appointment for this patient straight away - a first assessment, by default. */
  scheduleFor?: string;
  /** The appointment type that opening pre-selects, alongside `scheduleFor` - a first assessment unless told otherwise. */
  scheduleType?: AppointmentType;
}

export default function CalendarView({
  initialAppointments,
  workoutSessions = [],
  patients,
  patientsWithoutNextVisit,
  scheduleFor,
  scheduleType,
}: CalendarViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [showScheduleModal, setShowScheduleModal] = useState(!!scheduleFor);
  const [selectedAppointment, setSelectedAppointment] = useState<SerializedAppointment | null>(null);
  /** The appointment open in the edit form, if any. */
  const [editingAppointment, setEditingAppointment] = useState<SerializedAppointment | null>(null);
  /** Delete asks first: true while "Delete this appointment?" is showing. */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; message: string } | null>(null);

  /*
   * Deleting cancels: the record stays for history and the patient is told,
   * but a cancelled visit no longer has a place on the calendar.
   */
  const visibleAppointments = useMemo(
    () => initialAppointments.filter((a) => a.status !== 'cancelled'),
    [initialAppointments]
  );

  // The confirmation after an edit or delete clears itself.
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const closeDetails = () => {
    setSelectedAppointment(null);
    setConfirmingDelete(false);
  };

  const deleteSelected = async () => {
    if (!selectedAppointment) return;
    setDeleting(true);
    const result = await cancelAppointmentAction(selectedAppointment.id, 'Removed from the calendar by the physiotherapist');
    setDeleting(false);
    setNotice(
      result.ok
        ? {
            ok: true,
            message: selectedAppointment.notifyPatient
              ? 'Appointment deleted. The patient has been told.'
              : 'Appointment deleted.',
          }
        : result
    );
    if (result.ok) closeDetails();
  };
  const completeSelected = async () => {
    if (!selectedAppointment) return;
    setCompleting(true);
    const result = await completeAppointmentAction(selectedAppointment.id);
    setCompleting(false);
    setNotice(result);
    if (result.ok) closeDetails();
  };
  const uncompleteSelected = async () => {
    if (!selectedAppointment) return;
    setCompleting(true);
    const result = await uncompleteAppointmentAction(selectedAppointment.id);
    setCompleting(false);
    setNotice(result);
    if (result.ok) closeDetails();
  };

  const [initialPatientUid, setInitialPatientUid] = useState<string | undefined>(scheduleFor);
  /** A free spot clicked on the calendar, to book there. */
  const [slot, setSlot] = useState<{ date: string; time: string } | null>(null);
  const [showAssessmentForm, setShowAssessmentForm] = useState(false);
  const [assessmentAppointmentId, setAssessmentAppointmentId] = useState<string | null>(null);
  /** Which assessment flow the "Open assessment form" button opens - the appointment's own type. */
  const [assessmentKind, setAssessmentKind] = useState<'first_assessment' | 'general_assessment'>('first_assessment');

  // Build patient names map (memoized to prevent infinite re-renders)
  const patientNames = useMemo(() => {
    return patients.reduce((acc, p) => {
      acc[p.uid] = p.name;
      return acc;
    }, {} as Record<string, string>);
  }, [patients]);

  // Navigate date
  const navigate = (direction: 'prev' | 'next') => {
    const newDate = new Date(currentDate);

    if (viewMode === 'day') {
      newDate.setDate(currentDate.getDate() + (direction === 'next' ? 1 : -1));
    } else if (viewMode === 'week') {
      newDate.setDate(currentDate.getDate() + (direction === 'next' ? 7 : -7));
    } else {
      newDate.setMonth(currentDate.getMonth() + (direction === 'next' ? 1 : -1));
    }

    setCurrentDate(newDate);
  };

  const goToToday = () => {
    setCurrentDate(new Date());
  };

  // Handler to open schedule modal with patient pre-selected
  const handleScheduleForPatient = (patientUid: string) => {
    setInitialPatientUid(patientUid);
    setShowScheduleModal(true);
  };

  // Handler to close schedule modal
  const closeScheduleModal = () => {
    setShowScheduleModal(false);
    setInitialPatientUid(undefined);
    setSlot(null);
    // Drop `?schedule=` so a reload does not open the form again.
    if (scheduleFor) window.history.replaceState(null, '', window.location.pathname);
  };

  // Handler to open assessment form
  const handleFillAssessment = (appointmentId: string, kind: 'first_assessment' | 'general_assessment') => {
    setAssessmentAppointmentId(appointmentId);
    setAssessmentKind(kind);
    setShowAssessmentForm(true);
    setSelectedAppointment(null); // Close appointment details modal
  };

  // Handler to close assessment form
  const closeAssessmentForm = () => {
    setShowAssessmentForm(false);
    setAssessmentAppointmentId(null);
  };

  // Get current period label, as the wireflow writes it: "22 – 27 September 2026".
  const getPeriodLabel = () => {
    if (viewMode === 'day') {
      return currentDate.toLocaleDateString('en-GB', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    }
    if (viewMode === 'week') {
      const weekStart = getWeekStart(currentDate);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);

      const month = (d: Date) => d.toLocaleDateString('en-GB', { month: 'long' });
      const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
      return sameMonth
        ? `${weekStart.getDate()} – ${weekEnd.getDate()} ${month(weekEnd)} ${weekEnd.getFullYear()}`
        : `${weekStart.getDate()} ${month(weekStart)} – ${weekEnd.getDate()} ${month(weekEnd)} ${weekEnd.getFullYear()}`;
    }
    return currentDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  };

  const monthLabel = currentDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

  // This real calendar week's visits, for the summary cards - independent of whatever period is navigated to below.
  const thisWeekStats = useMemo(() => {
    const start = getWeekStart(new Date());
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    const startKey = ymd(start);
    const endKey = ymd(end);
    const inWeek = visibleAppointments.filter((a) => a.date >= startKey && a.date <= endKey);
    let completed = 0;
    let upcoming = 0;
    let missedOrNotCompleted = 0;
    for (const a of inWeek) {
      const outcome = appointmentOutcome(a);
      if (outcome === 'completed') completed++;
      else if (outcome === 'upcoming') upcoming++;
      else if (outcome === 'missed' || outcome === 'not_completed') missedOrNotCompleted++;
    }
    return { total: inWeek.length, completed, upcoming, missedOrNotCompleted };
  }, [visibleAppointments]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Calendar"
        description={monthLabel}
        action={
          <PrimaryButton onClick={() => setShowScheduleModal(true)}>
            <Plus size={16} />
            Schedule appointment
          </PrimaryButton>
        }
      />

      {/* Weekly summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#E3E8E6] bg-white p-5">
          <p className="text-sm text-[#6B7572]">This week</p>
          <p className="mt-1 text-2xl font-semibold text-[#1A1F1E]">
            {thisWeekStats.total} <span className="text-sm font-medium text-[#6B7572]">appointments</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#E3E8E6] bg-white p-5">
          <p className="text-sm text-[#6B7572]">Completed</p>
          <p className="mt-1 text-2xl font-semibold text-sr-green">{thisWeekStats.completed}</p>
        </div>
        <div className="rounded-2xl border border-[#E3E8E6] bg-white p-5">
          <p className="text-sm text-[#6B7572]">Upcoming</p>
          <p className="mt-1 text-2xl font-semibold text-[#2F6FEB]">{thisWeekStats.upcoming}</p>
        </div>
        <div className="rounded-2xl border border-sr-red/20 bg-sr-red-soft p-5">
          <p className="text-sm text-sr-red">Missed or not completed</p>
          <p className="mt-1 text-2xl font-semibold text-sr-red">{thisWeekStats.missedOrNotCompleted}</p>
        </div>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* View Mode Tabs */}
        <div className="flex items-center gap-1">
          {(['day', 'week', 'month'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                viewMode === mode ? 'bg-[#0F2B27] text-white' : 'text-[#3F4745] hover:bg-white'
              }`}
            >
              {mode.charAt(0).toUpperCase() + mode.slice(1)}
            </button>
          ))}
        </div>

        {/* Navigation */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('prev')}
            aria-label="Previous"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#D5DCDA] bg-white text-[#3F4745] hover:bg-[#F3F6F5]"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="min-w-[12rem] text-center text-[15px] font-semibold text-[#1A1F1E]">
            {getPeriodLabel()}
          </span>
          <button
            type="button"
            onClick={() => navigate('next')}
            aria-label="Next"
            className="flex h-7 w-7 items-center justify-center rounded-md border border-[#D5DCDA] bg-white text-[#3F4745] hover:bg-[#F3F6F5]"
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            onClick={goToToday}
            className="ml-1 rounded-md px-2.5 py-1 text-sm font-semibold text-[#10806C] hover:bg-white"
          >
            Today
          </button>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-2">
          {LEGEND.map((item) => (
            <span
              key={item.label}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E8E6] bg-white px-2.5 py-1 text-xs font-semibold text-[#1A1F1E]"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.bg }} />
              {item.label}
            </span>
          ))}
        </div>
      </div>

      {/* Calendar Grid */}
      <CalendarGrid
        appointments={visibleAppointments}
        workoutSessions={workoutSessions}
        patientNames={patientNames}
        viewMode={viewMode}
        currentDate={currentDate}
        onAppointmentClick={(appt) => {
          setSelectedAppointment(appt);
        }}
        onSlotClick={(date, time) => {
          setSlot({ date, time });
          setShowScheduleModal(true);
        }}
      />

      {/* Secondary Sections */}
      <PatientsWithoutNextVisit
        patients={patientsWithoutNextVisit}
        onSchedule={handleScheduleForPatient}
      />

      {/* Appointment Details (if selected) */}
      {selectedAppointment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2B27]/40 p-4">
          <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-xl">
            <div className="flex items-start justify-between px-6 pb-4 pt-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sr-purple-soft text-base font-semibold text-sr-purple">
                  {(patientNames[selectedAppointment.patientUid] || '?').charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-semibold text-[#1A1F1E]">
                    {patientNames[selectedAppointment.patientUid] || 'Unknown patient'}
                  </h3>
                  <p className="text-sm text-[#6B7572]">
                    {APPOINTMENT_TYPE_LABELS[selectedAppointment.type]} · {selectedAppointment.durationMinutes} min
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeDetails}
                aria-label="Close"
                className="shrink-0 rounded-md p-1 text-[#6B7572] hover:bg-[#F3F6F5]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-3 px-6 pb-5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#E3E8E6] p-3">
                  <p className="text-xs text-[#6B7572]">Date</p>
                  <p className="mt-0.5 font-semibold text-[#1A1F1E]">
                    {new Date(`${selectedAppointment.date}T00:00:00`).toLocaleDateString('en-GB', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </p>
                </div>
                <div className="rounded-xl border border-[#E3E8E6] p-3">
                  <p className="text-xs text-[#6B7572]">Time</p>
                  <p className="mt-0.5 font-semibold text-[#1A1F1E]">
                    {selectedAppointment.startTime} – {endTimeOf(selectedAppointment.startTime, selectedAppointment.durationMinutes)}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#E3E8E6] p-3">
                <p className="text-xs text-[#6B7572]">Status</p>
                {(() => {
                  const colors = APPOINTMENT_OUTCOME_COLORS[appointmentOutcome(selectedAppointment)];
                  return (
                    <p className="mt-1 inline-flex items-center gap-1.5 font-semibold" style={{ color: colors.bg }}>
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: colors.bg }} />
                      {colors.label}
                    </p>
                  );
                })()}
              </div>

              {(selectedAppointment.type === 'first_assessment' || selectedAppointment.type === 'general_assessment') && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E3E8E6] p-3">
                  <div className="min-w-0">
                    <p className="text-xs text-[#6B7572]">Assessment form</p>
                    <p
                      className={`font-semibold ${
                        selectedAppointment.assessmentStatus === 'completed'
                          ? 'text-sr-green'
                          : selectedAppointment.assessmentStatus === 'draft'
                            ? 'text-sr-amber'
                            : 'text-[#1A1F1E]'
                      }`}
                    >
                      {assessmentFormLabel(selectedAppointment.assessmentStatus)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleFillAssessment(selectedAppointment.id, selectedAppointment.type as 'first_assessment' | 'general_assessment')}
                    className="shrink-0 rounded-lg border border-[#D5DCDA] bg-white px-3 py-1.5 text-sm font-semibold text-sr-green hover:bg-sr-green-soft"
                  >
                    {selectedAppointment.assessmentStatus === 'draft'
                      ? 'Continue form →'
                      : selectedAppointment.assessmentStatus === 'completed'
                        ? 'Open form →'
                        : 'Fill form →'}
                  </button>
                </div>
              )}

              {/* Once the intake form is completed: a quick physical test with no condition behind it, and booking a review visit - same two actions the Patients list offers. */}
              {selectedAppointment.type === 'first_assessment' && selectedAppointment.assessmentStatus === 'completed' && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleFillAssessment(selectedAppointment.id, 'general_assessment')}
                    title="Upload exercises for a quick visit with no condition behind it - saved separately from the intake form."
                    className="rounded-lg bg-sr-green-soft px-3 py-2 text-sm font-semibold text-sr-green hover:bg-sr-green-soft/70"
                  >
                    General assessment
                  </button>
                  <Link
                    href={`/dashboard/physio/calendar?schedule=${encodeURIComponent(selectedAppointment.patientUid)}&type=review`}
                    onClick={closeDetails}
                    title="Book a review visit for this patient on the calendar."
                    className="rounded-lg bg-sr-purple-soft px-3 py-2 text-center text-sm font-semibold text-sr-purple hover:bg-sr-purple-soft/70"
                  >
                    Review session
                  </Link>
                </div>
              )}

              {selectedAppointment.noteForPatient && (
                <div className="rounded-xl border border-[#E3E8E6] p-3">
                  <p className="text-xs text-[#6B7572]">Note for patient</p>
                  <p className="font-medium text-[#1A1F1E]">{selectedAppointment.noteForPatient}</p>
                </div>
              )}

              <div className="flex items-center justify-end border-t border-[#E3E8E6] pt-3">
                <Link
                  href={`/dashboard/physio/patients/${encodeURIComponent(selectedAppointment.patientUid)}`}
                  className="font-semibold text-sr-primary hover:underline"
                >
                  View patient
                </Link>
              </div>
            </div>

            {confirmingDelete ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E8E6] bg-sr-red-soft px-6 py-4">
                <p className="text-sm text-sr-red">
                  <span className="font-semibold">Delete this appointment?</span>
                  {selectedAppointment.notifyPatient ? ' The patient is told it is cancelled.' : ''}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleting}
                    className="rounded-lg border border-[#D5DCDA] bg-white px-4 py-2 text-sm font-semibold text-[#1A1F1E] hover:bg-[#F3F6F5]"
                  >
                    Keep it
                  </button>
                  <button
                    type="button"
                    onClick={deleteSelected}
                    disabled={deleting}
                    className="rounded-lg bg-sr-red px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
                  >
                    {deleting ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
              </div>
            ) : (
            <div className="flex flex-wrap justify-end gap-2 border-t border-[#E3E8E6] bg-[#F7F9F8] px-6 py-4">
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="mr-auto rounded-lg px-3 py-2 text-sm font-semibold text-sr-red hover:bg-sr-red-soft"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingAppointment(selectedAppointment);
                  closeDetails();
                }}
                className="rounded-lg border border-[#D5DCDA] bg-white px-4 py-2 text-sm font-semibold text-[#1A1F1E] hover:bg-[#F3F6F5]"
              >
                Reschedule
              </button>
              {selectedAppointment.status === 'completed' ? (
                <button
                  type="button"
                  onClick={uncompleteSelected}
                  disabled={completing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D8A4A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#17733D] disabled:opacity-60"
                >
                  {completing ? 'Saving…' : 'Undo completion'}
                </button>
              ) : selectedAppointment.status !== 'cancelled' && (
                <button
                  type="button"
                  onClick={completeSelected}
                  disabled={completing}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#1D8A4A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#17733D] disabled:opacity-60"
                >
                  {completing ? 'Saving…' : '✓ Mark completed'}
                </button>
              )}
            </div>
            )}
          </div>
        </div>
      )}

      {/* Edit an existing appointment - the same form, filled in. */}
      {editingAppointment && (
        <ScheduleAppointmentModal
          key={editingAppointment.id}
          open
          onClose={() => setEditingAppointment(null)}
          onSubmit={scheduleAppointmentAction}
          onUpdate={async (id, edit) => {
            const result = await updateAppointmentAction(id, edit);
            if (result.ok) setNotice({ ok: true, message: result.message });
            return result;
          }}
          editing={editingAppointment}
          patients={patients}
        />
      )}

      {notice && (
        <div
          role="status"
          onClick={() => setNotice(null)}
          className={`fixed right-6 top-6 z-[60] cursor-pointer rounded-lg px-4 py-3 text-sm text-white shadow-lg ${
            notice.ok ? 'bg-sr-dark' : 'bg-sr-red'
          }`}
        >
          {notice.message}
        </div>
      )}

      {/* Schedule Appointment Modal */}
      {/* Mounted only while open, and keyed by the patient, so each opening
          starts from a clean form with the right patient already chosen. */}
      {showScheduleModal && (
      <ScheduleAppointmentModal
        key={`${initialPatientUid ?? 'any'}-${slot?.date ?? ''}-${slot?.time ?? ''}`}
        open={showScheduleModal}
        onClose={closeScheduleModal}
        onSubmit={scheduleAppointmentAction}
        patients={patients}
        initialPatientUid={initialPatientUid}
        initialType={initialPatientUid === scheduleFor ? scheduleType : undefined}
        initialDate={slot?.date}
        initialTime={slot?.time}
      />
      )}

      {/* Initial assessment, for a first-assessment appointment. */}
      {showAssessmentForm && assessmentKind === 'first_assessment' && assessmentAppointmentId && (() => {
        const appointment = initialAppointments.find((a) => a.id === assessmentAppointmentId);
        const patientUid = appointment?.patientUid || '';
        const patientName = patientNames[patientUid] || 'Unknown Patient';

        return (
          <InitialAssessmentModal
            key={assessmentAppointmentId}
            onClose={closeAssessmentForm}
            formId={assessmentAppointmentId}
            patientUid={patientUid}
            patientName={patientName}
          />
        );
      })()}

      {/* General Assessment Modal - a quick visit with no condition behind it, saved into general_assessment, not intake_forms. */}
      {showAssessmentForm && assessmentKind === 'general_assessment' && assessmentAppointmentId && (() => {
        const appointment = initialAppointments.find((a) => a.id === assessmentAppointmentId);
        const patientUid = appointment?.patientUid || '';
        const patientName = patientNames[patientUid] || 'Unknown Patient';

        return (
          <GeneralAssessmentModal
            open={showAssessmentForm}
            onClose={closeAssessmentForm}
            appointmentId={assessmentAppointmentId}
            patientUid={patientUid}
            patientName={patientName}
            onLoad={loadGeneralAssessmentAction}
            onLoadExercises={getExercisesAction}
            onUpload={uploadGeneralAssessmentDay0Action}
            onLoadPain={generalAssessmentPainAction}
            onLoadRecords={generalAssessmentPerformanceAction}
          />
        );
      })()}
    </div>
  );
}

// 'YYYY-MM-DD', to compare against appointments' own date strings.
function ymd(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// The end of an appointment, for the detail panel's "Time" card.
function endTimeOf(startTime: string, durationMinutes: number): string {
  const [hours, minutes] = startTime.split(':').map(Number);
  const totalMinutes = hours * 60 + minutes + durationMinutes;
  const endHours = Math.floor(totalMinutes / 60) % 24;
  const endMinutes = totalMinutes % 60;
  return `${String(endHours).padStart(2, '0')}:${String(endMinutes).padStart(2, '0')}`;
}

// Helper to get Monday of the week
function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day; // Monday as first day
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}
