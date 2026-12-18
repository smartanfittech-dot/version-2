'use client';

/**
 * Initial assessment, opened from the Patients list or a first-assessment
 * appointment. A patient with no condition yet goes straight to the three
 * steps: the condition (injury, side, joint); the physical exam - pick
 * exercises, reps or a hold each, and Send them to the patient's app, as on a
 * General Assessment; and, once the patient has filmed them, the workout
 * plan - the exercises, their sets, and the days they go on the Program. Done
 * on the plan completes the condition and closes the window. An exercise not
 * filmed on Day 0 goes through the physical exam before it joins the plan.
 * On a completed condition that Send reopens it, as the assessment app does,
 * and its plan's Done puts only the new exercises on the Program.
 *
 * Edit form opens on the patient's conditions. One that was sent shows its
 * assessment so far, where more exercises can be added and sent, and its plan
 * made or changed; each recorded exercise opens its session in 3D.
 *
 * Saves into `users/{uid}/intake_forms/{formId}/conditions/{id}`: the
 * condition's `physicalExam.day0` and `workoutPlan`, with today's programme
 * and the plan's days on the Program - what the patient app reads.
 */

import { Fragment, useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Clipboard, Plus, Send } from '@/components/icons';
import { day0Sent, day0Uploaded, isRecord, onProgramIds, type ConditionAssessment, type Day0Exercise } from '@/lib/assessments/schema';
import { isoDay } from '@/lib/sessions/model';
import type { ProgramSchedule } from '@/shared/programSchedule';
import {
  day0PainAction,
  day0PerformanceAction,
  day0RecordsAction,
  getExercisesAction,
  loadConditionsAction,
  saveConditionDraftAction,
  savePlanAction,
  sendConditionAction,
  type ConditionFields,
} from '@/app/dashboard/physio/calendar/actions';
import { ErrorLine, firstNameOf, Loading, ModalHeader, NotFilmedConfirm, SentMoment, UnsentConfirm, useCloseAfterSent } from './AssessmentParts';
import ConditionForm, { conditionLabel, missingOf, type Missing } from './ConditionForm';
import ConditionList from './ConditionList';
import GeneralAssessmentPicker, { type CatalogueExercise } from './GeneralAssessmentPicker';
import GeneralAssessmentResults from './GeneralAssessmentResults';
import { notSentText, removedOf, unsentOf, useDay0Picks } from './useDay0Picks';
import WorkoutPlanStep, { planStart, resumePlan, scheduleSummary, toPlanExercise, type PlanDraft } from './WorkoutPlanStep';
import './initial-assessment.css';

type View = 'loading' | 'list' | 'condition' | 'exam' | 'results' | 'plan';

/** The moment after a Send or a plan: what it says, and where the window goes next. */
interface Sent {
  title: string;
  detail: string;
  then: 'results' | 'plan' | 'close';
}

const STEPS = ['Condition', 'Physical exam', 'Workout plan'] as const;
const STEP_OF: Partial<Record<View, number>> = { condition: 1, exam: 2, plan: 3 };

const fieldsOf = (c: ConditionAssessment): ConditionFields => ({
  id: c.id,
  condition: c.condition,
  injuredSide: c.injuredSide,
  injuredJoint: c.injuredJoint,
});

const blank = (): ConditionFields => ({ id: crypto.randomUUID(), condition: '', injuredSide: null, injuredJoint: null });

/** What was sent today for this condition - another day's Day 0 is not added to. */
const sentToday = (c: ConditionAssessment | undefined): Day0Exercise[] =>
  c?.physicalExam.day0?.date === isoDay(new Date()) ? day0Uploaded(c.physicalExam.day0) : [];

/** What a Send adds to: today's batch - or, once completed, everything on the app for it, whatever the day. */
const sentBefore = (c: ConditionAssessment | undefined): Day0Exercise[] => (c && isRecord(c) ? day0Sent(c) : sentToday(c));

/** The exam's first picks: today's batch, or a reopened condition's new ones. */
const examStart = (c: ConditionAssessment | undefined): Day0Exercise[] =>
  c && isRecord(c) ? (c.reopened ? (c.physicalExam.day0?.exercises ?? []) : []) : sentToday(c);

const BUTTON = 'inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold transition-colors disabled:opacity-60';
const PRIMARY = `${BUTTON} bg-sr-primary px-5 text-white shadow-sm hover:bg-sr-primary-hover`;
const GHOST = `${BUTTON} border border-sr-control bg-white text-sr-ink hover:bg-sr-shelf`;
const BACK = 'inline-flex items-center gap-1 text-sm font-semibold text-sr-muted hover:text-sr-ink';

function Stepper({ step }: { step: number }) {
  const dot = (n: number, label: string) => {
    const done = step > n;
    const active = step === n;
    return (
      <div className="flex items-center gap-2.5">
        <span
          className={`flex h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold ${
            done ? 'bg-sr-primary text-white' : active ? 'border-2 border-sr-primary bg-white text-sr-primary-hover' : 'bg-white text-sr-muted ring-1 ring-sr-control'
          }`}
        >
          {done ? <Check size={15} /> : n}
        </span>
        <span className={`text-sm font-semibold ${done || active ? 'text-sr-ink' : 'text-sr-muted'}`}>{label}</span>
      </div>
    );
  };
  return (
    <div className="flex items-center gap-3.5 border-b border-sr-line bg-sr-shelf px-6 py-3.5">
      {STEPS.map((label, i) => (
        <Fragment key={label}>
          {i > 0 && (
            <span className="h-0.5 flex-1 overflow-hidden rounded bg-sr-control">
              {step > i && <span className={`block h-full w-full bg-sr-primary ${step === i + 1 ? 'ia-fill' : ''}`} />}
            </span>
          )}
          {dot(i + 1, label)}
        </Fragment>
      ))}
    </div>
  );
}

interface Props {
  onClose: (changed: boolean) => void;
  /** The intake form to open - an appointment's, or the one the patient keeps; null makes one on the first save. */
  formId: string | null;
  patientUid: string;
  patientName: string;
}

export default function InitialAssessmentModal({ onClose, formId: givenFormId, patientUid, patientName }: Props) {
  const [view, setView] = useState<View>('loading');
  const [formId, setFormId] = useState<string | null>(givenFormId);
  const [conditions, setConditions] = useState<ConditionAssessment[]>([]);
  /** The condition being made or looked at. */
  const [fields, setFields] = useState<ConditionFields>(blank);
  /** Where Back from the exercise picker goes. */
  const [examFrom, setExamFrom] = useState<'condition' | 'list' | 'results' | 'plan'>('condition');
  /** The new-condition card open on the conditions page. */
  const [adding, setAdding] = useState(false);
  const [missing, setMissing] = useState<Missing>(null);
  const [tries, setTries] = useState(0);
  const [catalogue, setCatalogue] = useState<CatalogueExercise[]>([]);
  const { picks, ref: picksRef, setPicks, toggle, setDose } = useDay0Picks();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** The "sent" moment while it shows; null otherwise. */
  const [sent, setSent] = useState<Sent | null>(null);
  /** The days the plan being made goes on. */
  const [schedule, setSchedule] = useState<ProgramSchedule | null>(null);
  /** The plan left for the physical exam, to come back to. */
  const [planDraft, setPlanDraft] = useState<PlanDraft | null>(null);
  /** An exercise not filmed on Day 0, added to the plan: asked about before the exam. */
  const [notFilmed, setNotFilmed] = useState<CatalogueExercise | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  /** Anything saved, so the list can show it. */
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    let cancelled = false;
    loadConditionsAction(patientUid, givenFormId).then((r) => {
      if (cancelled) return;
      if (!r.ok) setError('Could not load this patient’s assessment.');
      setFormId(r.formId);
      setConditions(r.conditions);
      setView(r.conditions.length ? 'list' : 'condition');
    });
    return () => {
      cancelled = true;
    };
  }, [patientUid, givenFormId]);

  // The library is only needed by the picker: loaded when it first opens, so it does not hold up the conditions page.
  const needCatalogue = view === 'exam' || view === 'condition' || view === 'plan';
  useEffect(() => {
    if (!needCatalogue || catalogue.length) return;
    let cancelled = false;
    getExercisesAction().then((r) => !cancelled && r.ok && setCatalogue(r.data));
    return () => {
      cancelled = true;
    };
  }, [needCatalogue, catalogue.length]);

  const close = () => onClose(changed || sent !== null);

  const current = conditions.find((c) => c.id === fields.id);
  const already = sentBefore(current);
  const unsent = view === 'exam' ? unsentOf(picks, already) : [];
  /** Sent before, and taken off since: the next Send takes them off the app. */
  const removed = view === 'exam' ? removedOf(picks, examStart(current)) : [];
  const toSend = notSentText(unsent, removed);
  const isNew = !current;
  const day0Ids = new Set((current ? day0Sent(current) : []).map((e) => e.exerciseId));
  const onProgram = current ? onProgramIds(current) : new Set<string>();
  /** What the plan takes without a trip to the exam: what was sent on Day 0, and what its saved plan has. */
  const planAllowed = new Set([...day0Ids, ...(current?.workoutPlan?.exercises ?? []).map((e) => e.exerciseId)]);
  const firstName = firstNameOf(patientName);

  const go = (next: View) => {
    setError('');
    setView(next);
  };

  const toExam = (from: typeof examFrom, start: Day0Exercise[]) => {
    const m = missingOf(fields);
    setMissing(m);
    setTries((t) => t + 1);
    if (m) return;
    setPicks(start);
    setExamFrom(from);
    go('exam');
  };

  const open = (c: ConditionAssessment) => {
    setFields(fieldsOf(c));
    setAdding(false);
    setMissing(null);
    if (day0Sent(c).length) return go('results');
    setPicks(c.physicalExam.day0?.exercises ?? []);
    setExamFrom('list');
    go('exam');
  };

  const saved = (condition: ConditionAssessment, form: string) => {
    setFormId(form);
    setConditions((all) => (all.some((c) => c.id === condition.id) ? all.map((c) => (c.id === condition.id ? condition : c)) : [...all, condition]));
    setChanged(true);
  };

  const send = async () => {
    setBusy(true);
    setError('');
    const batch = picksRef.current;
    const r = await sendConditionAction(patientUid, formId, fields, batch);
    setBusy(false);
    setConfirmLeave(false);
    if (!r.ok || !r.condition || !r.formId) return setError(r.message);
    saved(r.condition, r.formId);
    setSent({
      title: batch.length ? `Sent to ${firstName}’s app` : `Taken off ${firstName}’s app`,
      detail: batch.length
        ? `${conditionLabel(fields)} · ${batch.length} exercise${batch.length === 1 ? '' : 's'} ready to film`
        : `${conditionLabel(fields)} is completed again, as it was`,
      then: examFrom === 'plan' ? 'plan' : 'results',
    });
  };

  /** The saved plan, or Day 0's exercises - or the plan left for the exam, with what was sent there added. */
  const toPlan = () => {
    const day0 = current?.physicalExam.day0;
    if (!day0) return;
    const start = planDraft ? resumePlan(planDraft, day0Sent(current)) : planStart(current, day0.date);
    setPlanDraft(null);
    setPicks(start.picks);
    setSchedule(start.schedule);
    go('plan');
  };

  // After a Send the window shows what went, or goes back to the plan it came from; after the plan it closes.
  useCloseAfterSent(sent !== null, () => {
    if (sent?.then === 'close') return close();
    setSent(null);
    if (sent?.then === 'plan') return toPlan();
    go('results');
  });

  /** A row on the Program already stays; one not filmed goes through the physical exam first. */
  const togglePlan = (ex: CatalogueExercise) => {
    if (onProgram.has(ex.exerciseId)) return;
    if (planAllowed.has(ex.exerciseId) || picksRef.current.some((p) => p.exerciseId === ex.exerciseId)) toggle(ex);
    else setNotFilmed(ex);
  };

  /** To the physical exam with the exercise to film, keeping the plan to come back to. */
  const examForPlan = (ex: CatalogueExercise) => {
    setNotFilmed(null);
    if (!schedule) return;
    setPlanDraft({ picks: picksRef.current, schedule, day0Ids });
    setPicks(examStart(current));
    toggle(ex);
    setExamFrom('plan');
    go('exam');
  };

  const summary = schedule && scheduleSummary(schedule);
  /** The plan's exercises not on the Program yet, of a completed or reopened one. */
  const newCount = picks.filter((p) => !onProgram.has(p.exerciseId)).length;
  /** Completed and not reopened: nothing to Done until an exercise is sent from the physical exam. */
  const planLocked = onProgram.size > 0 && !current?.reopened;

  const savePlan = async () => {
    if (!schedule || !summary) return;
    setBusy(true);
    setError('');
    const plan = picksRef.current;
    const r = await savePlanAction(patientUid, formId, fields, plan.map(toPlanExercise), schedule);
    setBusy(false);
    if (!r.ok || !r.condition || !r.formId) return setError(r.message);
    saved(r.condition, r.formId);
    const days = r.days ?? 0;
    setSent(
      onProgram.size
        ? {
            title: newCount ? `Added to ${firstName}’s Program` : `${conditionLabel(fields)} completed`,
            detail: `${newCount} new exercise${newCount === 1 ? '' : 's'} · ${days} day${days === 1 ? '' : 's'} from tomorrow`,
            then: 'close',
          }
        : {
            title: `Plan added to ${firstName}’s Program`,
            detail: `${plan.length} exercise${plan.length === 1 ? '' : 's'} · ${summary.days} day${summary.days === 1 ? '' : 's'} · ${summary.when} · ${summary.range}`,
            then: 'close',
          }
    );
  };

  const saveDraft = async () => {
    const m = missingOf(fields);
    setMissing(m);
    setTries((t) => t + 1);
    if (m) return;
    setBusy(true);
    const r = await saveConditionDraftAction(patientUid, formId, fields);
    setBusy(false);
    if (!r.ok) return setError(r.message);
    onClose(true);
  };

  /** A new condition begun on the conditions page goes back to its open card. */
  const backFromExam = () => {
    if (examFrom === 'plan') return toPlan();
    if (examFrom === 'list' && isNew) setAdding(true);
    go(examFrom);
  };

  const requestClose = () => (toSend ? setConfirmLeave(true) : close());

  const subtitle = [patientName, view !== 'list' && fields.condition.trim() && conditionLabel(fields)].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-sr-ink/60 p-4 backdrop-blur-[2px]">
      <div className="ia-modal relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <ModalHeader icon={<Clipboard size={19} />} title="Initial assessment" subtitle={subtitle} onClose={requestClose} />
        {(view === 'condition' || view === 'plan' || (view === 'exam' && isNew)) && <Stepper step={STEP_OF[view] ?? 1} />}

        {sent !== null && <SentMoment title={sent.title} detail={sent.detail} />}
        {confirmLeave && (
          <UnsentConfirm
            changed={[...unsent, ...removed].map((e) => e.name)}
            firstName={firstName}
            sending={busy}
            onSend={() => void send()}
            onLeave={close}
            onBack={() => setConfirmLeave(false)}
          />
        )}
        {notFilmed && (
          <NotFilmedConfirm name={notFilmed.name} firstName={firstName} onExam={() => examForPlan(notFilmed)} onBack={() => setNotFilmed(null)} />
        )}
        {error && <ErrorLine message={error} />}

        <div key={view} className="ia-step flex-1 overflow-y-auto px-7 py-6">
          {view === 'loading' && <Loading text="Loading the assessment..." />}

          {view === 'condition' && <ConditionForm value={fields} onChange={setFields} missing={missing} shakeKey={tries} />}

          {view === 'list' && (
            <div className="flex flex-col gap-3.5">
              <div>
                <h3 className="text-lg font-bold text-sr-ink">Conditions</h3>
                <p className="text-[13px] text-sr-muted">Open one to see its assessment so far, or add a new one.</p>
              </div>
              <ConditionList patientUid={patientUid} conditions={conditions} onOpen={open} onLoadRecords={day0RecordsAction} />
              {adding ? (
                <div className="ia-drop flex flex-col gap-4 rounded-2xl border-2 border-sr-primary bg-sr-primary-soft/30 p-4.5 shadow-[0_0_0_4px_var(--color-sr-primary-soft)]">
                  <span className="inline-flex items-center gap-1.5 self-start rounded-full bg-sr-primary px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" /> New condition
                  </span>
                  <ConditionForm value={fields} onChange={setFields} missing={missing} shakeKey={tries} />
                  <div className="flex justify-end gap-2.5">
                    <button type="button" onClick={() => setAdding(false)} className={GHOST}>
                      Cancel
                    </button>
                    <button type="button" onClick={() => toExam('list', [])} className={PRIMARY}>
                      Next: physical exam <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFields(blank());
                    setMissing(null);
                    setAdding(true);
                  }}
                  className="ia-start flex min-h-14 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-sr-primary/40 bg-white text-sm font-semibold text-sr-primary transition-colors hover:border-sr-primary hover:bg-sr-primary-soft/30"
                >
                  <Plus size={16} className="ia-start-plus" /> Add another condition
                </button>
              )}
            </div>
          )}

          {view === 'exam' && (
            <div>
              <h3 className="text-base font-bold text-sr-ink">Exercises to film</h3>
              <p className="text-[13px] text-sr-muted">
                {examFrom === 'plan'
                  ? `Send it to ${firstName}’s app to film. Once it’s sent you’re back on the workout plan, with it added.`
                  : `Pick from the list, set reps or a hold on the right, and send them to ${firstName}’s app.`}
              </p>
              <GeneralAssessmentPicker
                catalogue={catalogue}
                picks={picks}
                sentIds={new Set(already.map((e) => e.exerciseId))}
                onToggle={toggle}
                onDose={setDose}
              />
            </div>
          )}

          {view === 'plan' && schedule && (
            <WorkoutPlanStep
              firstName={firstName}
              catalogue={catalogue}
              picks={picks}
              day0Ids={day0Ids}
              onProgram={onProgram}
              schedule={schedule}
              onSchedule={setSchedule}
              onToggle={togglePlan}
              onDose={setDose}
            />
          )}

          {view === 'results' && current?.physicalExam.day0 && (
            <div className="flex flex-col gap-3">
              <button type="button" onClick={() => go('list')} className={`${BACK} self-start`}>
                <ChevronLeft size={15} /> Conditions
              </button>
              <GeneralAssessmentResults
                assessmentId={current.id}
                clinicSessions={current.physicalExam.day0.onboardingSessionIds}
                patientUid={patientUid}
                patientName={patientName}
                date={current.physicalExam.day0.date}
                sent={day0Sent(current)}
                sentAt={current.physicalExam.day0.uploadedAt}
                onLoadRecords={day0PerformanceAction}
                onLoadPain={day0PainAction}
              />
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 border-t border-sr-line bg-sr-shelf px-6 py-3.5">
          {view === 'condition' && (
            <>
              {conditions.length > 0 && (
                <button type="button" onClick={() => go('list')} className={BACK}>
                  <ChevronLeft size={15} /> Conditions
                </button>
              )}
              <button type="button" onClick={() => void saveDraft()} disabled={busy} className={GHOST}>
                {busy ? 'Saving…' : 'Save draft'}
              </button>
              <button type="button" onClick={() => toExam('condition', [])} className={`${PRIMARY} ml-auto`}>
                Next: physical exam <ChevronRight size={16} />
              </button>
            </>
          )}
          {view === 'exam' && (
            <>
              <button
                type="button"
                onClick={backFromExam}
                className={BACK}
              >
                <ChevronLeft size={15} /> Back
              </button>
              <span className="ml-auto text-xs text-sr-muted" role="status">
                {toSend ?? (picks.length ? 'Nothing new to send' : 'Nothing picked yet')}
              </span>
              <button type="button" onClick={() => void send()} disabled={busy || !toSend || !(picks.length || current?.reopened)} className={PRIMARY}>
                <Send size={15} /> {busy ? 'Sending…' : 'Send to app'}
              </button>
            </>
          )}
          {view === 'results' && (
            <>
              <button type="button" onClick={() => toExam('results', examStart(current))} className={GHOST}>
                <Plus size={15} /> Add exercises
              </button>
              <button type="button" onClick={toPlan} className={`${PRIMARY} ml-auto`}>
                {current && isRecord(current) ? 'Workout plan' : current?.workoutPlan?.exercises?.length ? 'Change workout plan' : 'Next: workout plan'}{' '}
                <ChevronRight size={16} />
              </button>
            </>
          )}
          {view === 'plan' && (
            <>
              <button type="button" onClick={() => go('results')} className={BACK}>
                <ChevronLeft size={15} /> Back
              </button>
              <span className="ml-auto text-xs text-sr-muted" role="status">
                {planLocked
                  ? `On ${firstName}’s Program · add exercises from the list`
                  : onProgram.size
                    ? `${newCount} new exercise${newCount === 1 ? '' : 's'} · on ${firstName}’s Program from tomorrow`
                    : picks.length && summary
                      ? `${picks.length} exercise${picks.length === 1 ? '' : 's'} · ${summary.days} day${summary.days === 1 ? '' : 's'} on ${firstName}’s Program`
                      : picks.length ? 'No days chosen' : 'Nothing in the plan yet'}
              </span>
              <button type="button" onClick={() => void savePlan()} disabled={busy || planLocked || !picks.length || !summary} className={PRIMARY}>
                <Check size={15} /> {busy ? 'Saving…' : 'Done'}
              </button>
            </>
          )}
          {(view === 'list' || view === 'loading') && (
            <button type="button" onClick={close} className={`${PRIMARY} ml-auto`}>
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
