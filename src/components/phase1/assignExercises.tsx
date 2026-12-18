/**
 * One patient's page: pick exercises from the library (or a whole template),
 * set how much of each, choose the days and the session, and assign.
 *
 * Days are worked out in the browser, on the physiotherapist's own calendar,
 * and sent as plain YYYY-MM-DD dates so no timezone can shift them. The server
 * writes one /rehab_programs document per day - the shape the patient app
 * already reads.
 */

'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Clock, Dumbbell, Calendar, Lightbulb, Plus, Search, Trash2, X } from '@/components/icons';
import { Avatar, PrimaryButton } from '@/components/dashboard/ui';
import { Panel } from '@/components/dashboard/widgets';
import type { Workout } from '@/lib/phase1/workouts';
import type { ProgramTemplate } from '@/lib/phase1/templates';
import type { ExerciseRequest, RehabProgram, SessionRequests } from '@/lib/phase1/programs';
import type { SessionTimeOfDay } from '@/lib/rehab/sessionTiming';
import { describePrescription } from '@/lib/rehab/prescription';
import type { AssignState } from '@/app/dashboard/physio/reminder/[patientId]/actions';

interface Row {
  exerciseId: string;
  sets: number;
  measure: 'reps' | 'time';
  reps: number;
  hold: number;
  notes: string;
  /**
   * With two sessions chosen (e.g. Morning + Evening), the one session this
   * exercise is for; null puts it in both.
   */
  only: SessionTimeOfDay | null;
}

const SLOTS: { id: SessionTimeOfDay; label: string }[] = [
  { id: 'morning', label: 'Morning' },
  { id: 'afternoon', label: 'Afternoon' },
  { id: 'evening', label: 'Evening' },
];

/** The session choices: one session, or Morning + Evening. */
const SESSION_CHOICES: { id: string; label: string; slots: SessionTimeOfDay[] }[] = [
  { id: 'morning', label: 'Morning', slots: ['morning'] },
  { id: 'evening', label: 'Evening', slots: ['evening'] },
  { id: 'morning+evening', label: 'Morning + Evening', slots: ['morning', 'evening'] },
];

/** Monday first, as a clinic week reads. Values are JS `getDay()`. */
const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

const MAX_DAYS = 84;

const noSubscribe = () => () => {};
const todayKey = () => dayKey(new Date());
const noToday = () => '';

/** Local YYYY-MM-DD - never toISOString, which is UTC. */
function dayKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseDay(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function scheduleDates(start: string, weeks: number, days: number[]) {
  if (!start || !days.length) return [];
  const first = parseDay(start);
  const out: string[] = [];
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    if (days.includes(d.getDay())) out.push(dayKey(d));
  }
  return out;
}

/** "Mon 14 Oct" */
function prettyDay(key: string) {
  return parseDay(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

/** Seed a row from the catalogue's dose text where it states a plain "3 x 10". */
function newRow(ex: Workout): Row {
  const sxr = ex.dose.match(/(\d+)\s*[x×]\s*(\d+)/i);
  const hold = ex.dose.match(/hold(?: about)? (\d+)\s*s/i) ?? ex.dose.match(/(\d+)\s*s hold/i);
  const timed = !sxr && !!hold;
  return {
    exerciseId: ex.exerciseId,
    sets: sxr ? Math.min(Number(sxr[1]), 10) : 3,
    measure: timed ? 'time' : 'reps',
    reps: sxr ? Math.min(Number(sxr[2]), 50) : 10,
    hold: hold ? Math.min(Number(hold[1]), 300) : 30,
    notes: '',
    only: null,
  };
}

export function AssignExercisesView({
  patient,
  catalogue,
  templates,
  programs,
  assign,
  clearDay,
  removeExercise,
  initialTemplateId,
}: {
  patient: {
    uid: string;
    name: string;
    email: string;
    age: number | null;
    condition: string;
    /** The patient's own profile photo, set from the mobile app; '' if none. */
    photoUrl?: string;
  };
  catalogue: Workout[];
  templates: ProgramTemplate[];
  /** Assigned days for this patient, newest first. */
  programs: RehabProgram[];
  /** Each session's own exercises, e.g. `{ morning: [...], evening: [...] }`. */
  assign: (patientId: string, dates: string[], sessions: SessionRequests) => Promise<AssignState>;
  /** Clears the given sessions of a day, or the whole day without any. */
  clearDay: (patientId: string, date: string, slots?: SessionTimeOfDay[]) => Promise<AssignState>;
  removeExercise: (
    patientId: string,
    date: string,
    slot: SessionTimeOfDay | null,
    instanceId: string
  ) => Promise<AssignState>;
  /** From Templates → Assign to a patient: start with this template's exercises. */
  initialTemplateId?: string;
}) {
  const router = useRouter();
  const byId = useMemo(() => new Map(catalogue.map((e) => [e.exerciseId, e])), [catalogue]);
  const conditions = useMemo(
    () => [...new Set(catalogue.map((e) => e.condition).filter(Boolean))],
    [catalogue]
  );


  const startTemplate = templates.find((t) => t.id === initialTemplateId);
  /** The one value every exercise in `list` shares for `k`, else 'all'. */
  const onlyValue = (list: Workout[], k: 'condition' | 'muscle') => {
    const values = [...new Set(list.map((e) => e[k]).filter(Boolean))];
    return values.length === 1 ? values[0] : 'all';
  };
  const [rows, setRows] = useState<Row[]>(() => startTemplate?.exercises.map(newRow) ?? []);
  const [search, setSearch] = useState('');
  // A template opens the library on its own injury / condition and muscle.
  const [condition, setCondition] = useState(() => (startTemplate ? onlyValue(startTemplate.exercises, 'condition') : 'all'));
  const [muscle, setMuscle] = useState(() => (startTemplate ? onlyValue(startTemplate.exercises, 'muscle') : 'all'));

  /** Muscles relevant to the chosen injury / condition - not every muscle in the library. */
  const muscles = useMemo(
    () =>
      [...new Set(catalogue.filter((e) => condition === 'all' || e.condition === condition).map((e) => e.muscle).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b)
      ),
    [catalogue, condition]
  );
  const [templateId, setTemplateId] = useState(startTemplate?.id ?? '');

  // Today is the browser's; empty on the server render, filled on hydration.
  const today = useSyncExternalStore(noSubscribe, todayKey, noToday);
  const [startChoice, setStart] = useState('');
  const start = startChoice || today;
  const [weeks, setWeeks] = useState(2);
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5, 6, 0]);
  const [sessionId, setSessionId] = useState('morning');
  const session = SESSION_CHOICES.find((c) => c.id === sessionId) ?? SESSION_CHOICES[0];
  const paired = session.slots.length > 1;
  const slotLabel = (id: SessionTimeOfDay) => SLOTS.find((x) => x.id === id)?.label ?? id;

  /** The rows each chosen session gets: its own, plus those set to both. */
  const bySlot = session.slots.map((slot) => ({
    slot,
    rows: rows.filter((r) => !paired || !r.only || r.only === slot),
  }));
  const filled = bySlot.filter((b) => b.rows.length);

  const chooseSession = (id: string) => {
    setSessionId(id);
    const next = SESSION_CHOICES.find((c) => c.id === id)?.slots ?? [];
    // A row set to a session that is no longer chosen goes back to both.
    setRows((r) => r.map((x) => (x.only && !next.includes(x.only) ? { ...x, only: null } : x)));
  };

  const [message, setMessage] = useState<AssignState | null>(null);
  const [pending, startTransition] = useTransition();
  const [clearing, setClearing] = useState<string | null>(null);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 5000);
    return () => clearTimeout(t);
  }, [message]);

  const chosen = new Set(rows.map((r) => r.exerciseId));
  const library = catalogue.filter((e) => {
    const q = search.trim().toLowerCase();
    return (
      (condition === 'all' || e.condition === condition) &&
      (muscle === 'all' || e.muscle === muscle) &&
      (!q ||
        e.name.toLowerCase().includes(q) ||
        e.condition.toLowerCase().includes(q) ||
        e.muscle.toLowerCase().includes(q) ||
        e.exerciseId.toLowerCase().includes(q))
    );
  });

  const dates = scheduleDates(start, weeks, days);

  const add = (ex: Workout) =>
    setRows((r) => (r.some((x) => x.exerciseId === ex.exerciseId) ? r : [...r, newRow(ex)]));
  const update = (id: string, patch: Partial<Row>) =>
    setRows((r) => r.map((x) => (x.exerciseId === id ? { ...x, ...patch } : x)));
  const remove = (id: string) => setRows((r) => r.filter((x) => x.exerciseId !== id));

  const applyTemplate = (id: string) => {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    // Show the library for what the template is for.
    setCondition(onlyValue(t.exercises, 'condition'));
    setMuscle(onlyValue(t.exercises, 'muscle'));
    setRows((r) => {
      const have = new Set(r.map((x) => x.exerciseId));
      return [...r, ...t.exercises.filter((e) => !have.has(e.exerciseId)).map(newRow)];
    });
  };

  /** Clear or remove something on one day, then show the result. */
  const changeDay = (date: string, op: () => Promise<AssignState>) => {
    setClearing(date);
    op()
      .then((result) => {
        setMessage(result);
        if (result.ok) router.refresh();
      })
      .catch(() => setMessage({ ok: false, message: 'Something went wrong. Please try again.' }))
      .finally(() => setClearing(null));
  };

  const submit = () => {
    setMessage(null);
    if (!rows.length) return setMessage({ ok: false, message: 'Add at least one exercise.' });
    if (!dates.length) return setMessage({ ok: false, message: 'Pick at least one day of the week.' });
    if (dates.length > MAX_DAYS) return setMessage({ ok: false, message: `That is ${dates.length} days; assign at most ${MAX_DAYS} at a time.` });

    if (!filled.length) return setMessage({ ok: false, message: 'Add at least one exercise.' });

    const toRequest = (r: Row): ExerciseRequest => ({
      exerciseId: r.exerciseId,
      sets: r.sets,
      useReps: r.measure === 'reps',
      useTime: r.measure === 'time',
      reps: r.reps,
      timeLimit: r.hold,
      notes: r.notes,
    });
    const sessions: SessionRequests = Object.fromEntries(filled.map((b) => [b.slot, b.rows.map(toRequest)]));

    startTransition(async () => {
      try {
        const result = await assign(patient.uid, dates, sessions);
        setMessage(result);
        if (result.ok) {
          setRows([]);
          setTemplateId('');
          router.refresh();
        }
      } catch {
        setMessage({ ok: false, message: 'Something went wrong. Please try again.' });
      }
    });
  };

  const field =
    'w-full rounded-lg border border-sr-line px-2.5 py-1.5 text-sm text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30';
  const filterField =
    'min-w-0 flex-1 truncate rounded-lg border border-sr-line px-2 py-1.5 text-xs text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30 sm:px-2.5 sm:text-sm';
  const meta = [patient.age ? `${patient.age} yrs` : '', patient.condition, patient.email].filter(Boolean).join(' · ');

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Avatar name={patient.name} photoUrl={patient.photoUrl} />
          <div>
            <h1 className="text-[22px] font-bold leading-tight tracking-tight text-sr-ink">{patient.name}</h1>
            <p className="mt-0.5 text-[13px] text-sr-muted">{meta || 'Assign exercises to this patient.'}</p>
          </div>
        </div>
        <Link
          href="/dashboard/physio/reminder"
          className="inline-flex items-center gap-1 rounded-lg border border-sr-control bg-white px-3.5 py-2 text-sm font-semibold text-sr-ink hover:bg-sr-shelf"
        >
          <ChevronLeft size={16} /> All patients
        </Link>
      </div>

      <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        {/* ---------- Library ---------- */}
        <div className="xl:sticky xl:top-0 xl:self-start">
          <Panel title="Exercise library" subtitle="Browse and select exercises for your patient" icon={Dumbbell}>
            <div className="space-y-2.5 p-4">
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sr-muted">
                  <Search size={15} />
                </span>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search exercises…"
                  className={`${field} pl-8`}
                />
              </div>
              <div className="flex flex-nowrap gap-1.5 sm:gap-2">
                <select value={templateId} onChange={(e) => applyTemplate(e.target.value)} className={filterField}>
                  <option value="">All protocols</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.exercises.length})
                    </option>
                  ))}
                </select>
                <select
                  value={condition}
                  onChange={(e) => {
                    const next = e.target.value;
                    setCondition(next);
                    // A muscle that has nothing under the new condition is cleared.
                    if (muscle !== 'all' && !catalogue.some((x) => x.muscle === muscle && (next === 'all' || x.condition === next))) {
                      setMuscle('all');
                    }
                  }}
                  className={filterField}
                >
                  <option value="all">All injuries / conditions</option>
                  {conditions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select value={muscle} onChange={(e) => setMuscle(e.target.value)} className={filterField} aria-label="Filter by muscle">
                  <option value="all">All muscles</option>
                  {muscles.map((m) => (
                    <option key={m} value={m}>
                      {m} ({catalogue.filter((e) => e.muscle === m && (condition === 'all' || e.condition === condition)).length})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <ul className="max-h-[560px] space-y-1.5 overflow-y-auto px-4 pb-4">
              {library.map((ex) => {
                const added = chosen.has(ex.exerciseId);
                return (
                  <li key={ex.exerciseId}>
                    <button
                      type="button"
                      onClick={() => (added ? remove(ex.exerciseId) : add(ex))}
                      className={`flex w-full items-center gap-2.5 rounded-lg border p-2 text-left transition-colors ${
                        added ? 'border-sr-primary bg-sr-primary-soft' : 'border-sr-line hover:bg-sr-shelf'
                      }`}
                    >
                      {ex.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ex.image} alt="" className="h-12 w-12 shrink-0 rounded-md object-contain" />
                      ) : (
                        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-sr-page text-sm font-semibold text-sr-muted">
                          {ex.name.charAt(0)}
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-sr-ink">{ex.name}</span>
                        <span className="block truncate text-[11px] text-sr-muted">{ex.condition}</span>
                        <Tags muscle={ex.muscle} category={ex.category} />
                      </span>
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                          added ? 'bg-sr-primary text-white' : 'border border-sr-control text-sr-muted'
                        }`}
                      >
                        {added ? <X size={14} /> : <Plus size={14} />}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!library.length && <li className="py-6 text-center text-sm text-sr-muted">No exercises match.</li>}
            </ul>
          </Panel>
        </div>

        <div className="min-w-0 space-y-5">
          {/* ---------- Prescription ---------- */}
          <Panel
            title={`Exercises to assign (${rows.length})`}
            subtitle="Pick exercises from the library, or add a whole template."
            icon={Plus}
            action={
              rows.length ? (
                <button type="button" onClick={() => setRows([])} className="text-xs font-semibold text-sr-muted hover:text-red-600">
                  Clear all
                </button>
              ) : undefined
            }
          >
            {rows.length === 0 ? (
              <div className="flex flex-col items-center gap-1 px-4 py-10 text-center">
                <p className="text-sm font-semibold text-sr-ink">No exercises added yet</p>
                <p className="max-w-sm text-sm text-sr-muted">
                  Select exercises from the library to create a custom plan for your patient.
                </p>
              </div>
            ) : (
              <ol className="divide-y divide-sr-line">
                {rows.map((r, i) => {
                  const ex = byId.get(r.exerciseId);
                  return (
                    <li key={r.exerciseId} className="px-4 py-3">
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sr-primary-soft text-xs font-bold text-sr-primary">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-sr-ink">{ex?.name ?? r.exerciseId}</p>
                          {ex && <Tags muscle={ex.muscle} category={ex.category} condition={ex.condition} />}
                          {ex?.dose && <p className="text-xs text-sr-muted">Suggested: {ex.dose}</p>}
                          <div className="mt-2 flex flex-wrap items-end gap-2.5">
                            <label className="w-16">
                              <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Sets</span>
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={r.sets}
                                onChange={(e) => update(r.exerciseId, { sets: Math.max(1, Number(e.target.value) || 1) })}
                                className={field}
                              />
                            </label>
                            <div>
                              <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Measure</span>
                              <div className="flex overflow-hidden rounded-lg border border-sr-line text-xs font-semibold">
                                {(['reps', 'time'] as const).map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => update(r.exerciseId, { measure: m })}
                                    className={`px-3 py-2 ${r.measure === m ? 'bg-sr-dark text-white' : 'bg-white text-sr-body hover:bg-sr-shelf'}`}
                                  >
                                    {m === 'reps' ? 'Reps' : 'Hold'}
                                  </button>
                                ))}
                              </div>
                            </div>
                            {r.measure === 'reps' ? (
                              <label className="w-16">
                                <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Reps</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={200}
                                  value={r.reps}
                                  onChange={(e) => update(r.exerciseId, { reps: Math.max(1, Number(e.target.value) || 1) })}
                                  className={field}
                                />
                              </label>
                            ) : (
                              <label className="w-20">
                                <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Hold (sec)</span>
                                <input
                                  type="number"
                                  min={1}
                                  max={600}
                                  value={r.hold}
                                  onChange={(e) => update(r.exerciseId, { hold: Math.max(1, Number(e.target.value) || 1) })}
                                  className={field}
                                />
                              </label>
                            )}
                            <label className="min-w-[10rem] flex-1">
                              <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Note to patient (optional)</span>
                              <input
                                value={r.notes}
                                onChange={(e) => update(r.exerciseId, { notes: e.target.value })}
                                placeholder="e.g. stop if pain goes above 5/10"
                                className={field}
                              />
                            </label>
                            {paired && (
                              <div>
                                <span className="mb-0.5 block text-[11px] font-medium text-sr-muted">Session</span>
                                <div className="flex overflow-hidden rounded-lg border border-sr-line text-xs font-semibold">
                                  {[null, ...session.slots].map((slot) => (
                                    <button
                                      key={slot ?? 'both'}
                                      type="button"
                                      onClick={() => update(r.exerciseId, { only: slot })}
                                      className={`px-3 py-2 ${
                                        r.only === slot ? 'bg-sr-dark text-white' : 'bg-white text-sr-body hover:bg-sr-shelf'
                                      }`}
                                    >
                                      {slot ? slotLabel(slot) : 'Both'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => remove(r.exerciseId)}
                          aria-label="Remove"
                          className="rounded-md p-1.5 text-sr-muted hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>

          {/* ---------- Schedule ---------- */}
          <Panel title="Schedule" subtitle="Set the timeline for the exercise plan" icon={Calendar}>
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap items-end gap-4">
                <label className="w-44">
                  <span className="mb-1 block text-xs font-medium text-sr-body">Start date</span>
                  <input type="date" value={start} min={today} onChange={(e) => setStart(e.target.value)} className={field} />
                </label>
                <label className="w-36">
                  <span className="mb-1 block text-xs font-medium text-sr-body">For</span>
                  <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} className={field}>
                    {[1, 2, 3, 4, 6, 8, 12].map((w) => (
                      <option key={w} value={w}>
                        {w} week{w > 1 ? 's' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex items-center gap-2 rounded-lg bg-sr-primary-soft px-3.5 py-2">
                  <Clock size={16} className="text-sr-primary" />
                  <span>
                    <span className="block text-[11px] text-sr-primary/80">Total duration</span>
                    <span className="block text-sm font-bold text-sr-primary">{weeks * 7} days</span>
                  </span>
                </div>
                <div>
                  <span className="mb-1 block text-xs font-medium text-sr-body">Session</span>
                  <div className="flex flex-wrap gap-1.5 text-sm font-medium">
                    {SESSION_CHOICES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => chooseSession(c.id)}
                        className={`rounded-lg px-3 py-1.5 ${
                          sessionId === c.id
                            ? 'bg-sr-dark text-white'
                            : 'border border-sr-line bg-white text-sr-body hover:bg-sr-shelf'
                        }`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-1 block text-xs font-medium text-sr-body">Days of the week</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((w) => {
                    const on = days.includes(w.day);
                    return (
                      <button
                        key={w.day}
                        type="button"
                        onClick={() => setDays((d) => (on ? d.filter((x) => x !== w.day) : [...d, w.day]))}
                        className={`h-9 w-12 rounded-lg text-sm font-semibold ${
                          on ? 'bg-sr-primary text-white' : 'border border-sr-line bg-white text-sr-muted hover:bg-sr-shelf'
                        }`}
                      >
                        {w.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-sr-shelf px-4 py-3">
                <p className="flex items-start gap-2 text-sm text-sr-body">
                  <Lightbulb size={16} className="mt-0.5 shrink-0 text-sr-primary" />
                  {rows.length && dates.length ? (
                    <>
                      {filled.map((b, i) => (
                        <span key={b.slot}>
                          {i > 0 && ' · '}
                          <b>{slotLabel(b.slot)}</b>: {b.rows.length} exercise{b.rows.length === 1 ? '' : 's'}
                        </span>
                      ))}{' '}
                      on <b>{dates.length}</b> day{dates.length === 1 ? '' : 's'}
                      {dates.length ? ` (${prettyDay(dates[0])} – ${prettyDay(dates[dates.length - 1])})` : ''}. Days that
                      already have {filled.length > 1 ? 'these sessions' : 'this session'} get them replaced.
                      {filled.length < session.slots.length && (
                        <span className="block text-xs text-amber-700">
                          {bySlot
                            .filter((b) => !b.rows.length)
                            .map((b) => slotLabel(b.slot))
                            .join(', ')}{' '}
                          has no exercises, so it is left as it is.
                        </span>
                      )}
                    </>
                  ) : (
                    'Add exercises and pick days to assign.'
                  )}
                </p>
                <PrimaryButton onClick={submit} disabled={pending || !rows.length || !dates.length}>
                  {pending ? 'Assigning…' : 'Assign to patient'}
                </PrimaryButton>
              </div>
            </div>
          </Panel>

          {/* ---------- Assigned: a week of day boxes, as the full dashboard's weekly plan ---------- */}
          <AssignedWeek
            programs={programs}
            today={today}
            clearing={clearing}
            onClear={(date, slots, what) => {
              if (!window.confirm(`Remove ${what} on ${prettyDay(date)}?`)) return;
              changeDay(date, () => clearDay(patient.uid, date, slots));
            }}
            onRemove={(date, slot, row) => {
              if (!window.confirm(`Remove ${row.name} from ${slot ? `the ${slot} of ` : ''}${prettyDay(date)}?`)) return;
              changeDay(date, () => removeExercise(patient.uid, date, slot, row.instanceId));
            }}
          />
        </div>
      </div>

      {message && (
        <div
          className={`fixed right-6 top-6 z-50 rounded-lg px-4 py-3 text-white shadow-lg ${message.ok ? 'bg-sr-primary' : 'bg-red-600'}`}
        >
          {message.message}
        </div>
      )}
    </>
  );
}

/** Muscle · category · injury / condition, as small pills. */
function Tags({ muscle, category, condition }: { muscle?: string; category?: string; condition?: string }) {
  const tags = [
    muscle && { text: muscle, tone: 'bg-sr-primary-soft text-sr-primary' },
    category && { text: category, tone: 'bg-sr-blue-soft text-sr-blue' },
    condition && { text: condition, tone: 'bg-sr-purple-soft text-sr-purple' },
  ].filter(Boolean) as { text: string; tone: string }[];
  if (!tags.length) return null;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {tags.map((t) => (
        <span key={t.text} className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold tracking-wide ${t.tone}`}>
          {t.text}
        </span>
      ))}
    </span>
  );
}


const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Monday of the week `key` falls in. */
function mondayOf(key: string) {
  const d = parseDay(key);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
}

function plusDays(key: string, n: number) {
  const d = parseDay(key);
  return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
}

/**
 * The assigned program a week at a time: seven day boxes side by side, each
 * with its sessions as tabs and one card per exercise - the layout of the full
 * dashboard's weekly plan, read-only here.
 */
function AssignedWeek({
  programs,
  today,
  clearing,
  onClear,
  onRemove,
}: {
  programs: RehabProgram[];
  today: string;
  /** The day being changed right now. */
  clearing: string | null;
  /** `slots` absent clears the whole day; `what` names it for the confirmation. */
  onClear: (date: string, slots: SessionTimeOfDay[] | undefined, what: string) => void;
  onRemove: (date: string, slot: SessionTimeOfDay | null, row: { name: string; instanceId: string }) => void;
}) {
  const [weekChoice, setWeek] = useState<string | null>(null);
  const week = weekChoice ?? (today ? mondayOf(today) : '');
  const [tab, setTab] = useState<Record<string, SessionTimeOfDay>>({});
  /** The one day whose clear options are open. */
  const [clearOpen, setClearOpen] = useState<string | null>(null);

  const byDate = useMemo(() => new Map(programs.map((p) => [p.date, p])), [programs]);
  const upcoming = programs.filter((p) => !today || p.date >= today).length;
  if (!week) return null;

  const days = Array.from({ length: 7 }, (_, i) => plusDays(week, i));
  const last = days[6];
  const label = `${parseDay(week).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} – ${parseDay(last).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}`;
  const clearButton =
    'rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-600 hover:bg-red-50 disabled:opacity-40';
  const navButton =
    'flex h-7 w-7 items-center justify-center rounded-md border border-sr-control bg-white text-sr-body hover:bg-sr-shelf';

  return (
    <section className="min-w-0 rounded-xl border border-sr-line bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-[15px] font-semibold text-sr-ink">
          <Calendar size={16} /> Assigned program
          <span className="text-xs font-normal text-sr-muted">
            {upcoming} upcoming day{upcoming === 1 ? '' : 's'}
          </span>
        </h2>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setWeek(plusDays(week, -7))} className={navButton} aria-label="Previous week">
            <ChevronLeft size={14} />
          </button>
          <span className="min-w-[9rem] text-center text-sm font-semibold text-sr-ink">{label}</span>
          <button type="button" onClick={() => setWeek(plusDays(week, 7))} className={navButton} aria-label="Next week">
            <ChevronLeft size={14} className="rotate-180" />
          </button>
          <button
            type="button"
            onClick={() => setWeek(null)}
            className="rounded-md px-2 py-1 text-sm font-semibold text-sr-primary hover:bg-sr-shelf"
          >
            Today
          </button>
        </div>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-175 grid-cols-7 gap-1.5">
          {days.map((date) => {
            const p = byDate.get(date);
            const split = SLOTS.filter((x) => p?.sessions[x.id]?.length);
            // A day saved before sessions existed is one undivided list.
            const slot = tab[date] ?? split[0]?.id;
            const rows = p ? (split.length ? (slot ? p.sessions[slot] ?? [] : []) : p.exercises) : [];
            const total = p ? (split.length ? split.reduce((n, x) => n + (p.sessions[x.id]?.length ?? 0), 0) : p.exercises.length) : 0;
            const isToday = date === today;

            return (
              <div
                key={date}
                className={`flex flex-col rounded-lg border bg-sr-shelf ${isToday ? 'border-sr-primary/40' : 'border-sr-line'}`}
              >
                <div className="flex items-baseline justify-between gap-1 px-2 pb-1 pt-1.5">
                  <span className={`text-[12.5px] font-semibold ${isToday ? 'text-sr-primary' : 'text-sr-ink'}`}>
                    {DAY_NAMES[parseDay(date).getDay()]}{' '}
                    <span className="text-[11px] font-normal text-sr-muted">{parseDay(date).getDate()}</span>
                  </span>
                  <span className="text-[10px] text-sr-muted">{total ? `${total} ex` : 'Rest'}</span>
                </div>

                <div className="flex-1 px-1.5 pb-1.5">
                  {split.length > 1 && (
                    <div className="mb-1 flex items-center gap-1 border-b border-sr-line px-0.5">
                      {split.map((x) => {
                        const active = x.id === slot;
                        const count = p?.sessions[x.id]?.length ?? 0;
                        return (
                          <button
                            key={x.id}
                            type="button"
                            onClick={() => setTab((t) => ({ ...t, [date]: x.id }))}
                            className={`-mb-px flex min-w-0 flex-1 items-center justify-center gap-0.5 truncate border-b-2 px-0.5 pb-1 text-[10.5px] font-semibold transition-colors ${
                              active ? 'border-sr-primary text-sr-ink' : 'border-transparent text-sr-muted hover:text-sr-ink'
                            }`}
                            title={`${x.label}${count ? ` (${count})` : ''}`}
                          >
                            <span className="truncate">{x.label}</span> {count}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {split.length === 1 && (
                    <p className="mb-1 px-1 text-[9.5px] font-semibold uppercase tracking-wide text-sr-primary">
                      {split[0].label}
                    </p>
                  )}

                  {rows.length === 0 ? (
                    <div className="flex h-16 items-center justify-center text-[11px] text-sr-muted">No exercises</div>
                  ) : (
                    <div className="max-h-90 space-y-1.5 overflow-y-auto pr-0.5">
                      {rows.map((e, i) => (
                        <div
                          key={`${e.instanceId}-${i}`}
                          className="group relative overflow-hidden rounded-lg border border-sr-line bg-white py-2 pl-3 pr-2 shadow-sm transition-shadow hover:shadow-md"
                        >
                          <span className="absolute inset-y-0 left-0 w-1 bg-sr-primary/70" aria-hidden="true" />
                          <p className="text-[13px] font-semibold leading-snug text-sr-ink wrap-break-word">{e.name}</p>
                          <p className="text-xs text-sr-muted">
                            {describePrescription(e)}
                            {e.position ? ` · ${e.position}` : ''}
                            {e.muscle ? ` · ${e.muscle}` : ''}
                          </p>
                          <div className="mt-1.5 flex gap-1">
                            <button
                              type="button"
                              disabled={clearing === date}
                              onClick={() => onRemove(date, split.length ? (slot ?? null) : null, e)}
                              className="rounded p-1 text-sr-muted hover:bg-sr-red-soft hover:text-sr-red disabled:opacity-40"
                              title="Remove this exercise"
                              aria-label={`Remove ${e.name}`}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clear: only on a day with something on it, and only once asked for. */}
                {total > 0 &&
                  (clearOpen !== date ? (
                    <button
                      type="button"
                      disabled={clearing === date}
                      onClick={() => setClearOpen(date)}
                      className={`m-1.5 mt-0 ${clearButton}`}
                    >
                      {clearing === date ? 'Clearing…' : 'Clear…'}
                    </button>
                  ) : (
                    <div className="m-1.5 mt-0 grid gap-1 rounded-md border border-red-100 bg-white p-1">
                      {split.length > 1 &&
                        split.map((x) => (
                          <button
                            key={x.id}
                            type="button"
                            disabled={clearing === date}
                            onClick={() => {
                              setClearOpen(null);
                              onClear(date, [x.id], `the ${x.label.toLowerCase()} session`);
                            }}
                            className={clearButton}
                          >
                            Clear {x.label} ({p?.sessions[x.id]?.length ?? 0})
                          </button>
                        ))}
                      <button
                        type="button"
                        disabled={clearing === date}
                        onClick={() => {
                          setClearOpen(null);
                          onClear(
                            date,
                            undefined,
                            split.length > 1 ? `every session (${split.map((x) => x.label).join(' + ')})` : 'everything assigned'
                          );
                        }}
                        className={clearButton}
                      >
                        {split.length > 1
                          ? `Clear ${split.map((x) => x.label).join(' + ')}`
                          : split.length === 1
                            ? `Clear ${split[0].label}`
                            : 'Clear day'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setClearOpen(null)}
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-sr-muted hover:bg-sr-shelf"
                      >
                        Cancel
                      </button>
                    </div>
                  ))}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
