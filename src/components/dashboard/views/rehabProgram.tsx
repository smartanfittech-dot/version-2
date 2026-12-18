/**
 * Rehab Program — the workout schedule planner.
 *
 * Three columns: the physiotherapist's patients, a draggable library of
 * exercises and templates, and a week of days to drop them onto. Each day
 * splits into three sessions - morning, afternoon, evening - so a patient can
 * be given a different set of exercises for each, instead of one list a day.
 *
 * An exercise appears at most ONCE per session. Dragging one that is already
 * in that session does not add a second row - a physiotherapist adjusts the
 * sets and reps of the existing entry instead, so a repeat is a slip rather
 * than an intention. The same exercise can appear in more than one session on
 * the same day (morning and evening, say) since those are prescribed
 * separately. Every path that can add to a session enforces this: drag, the
 * Add button, applying a template, and moving a row between sessions.
 *
 * Dropping a template adds a whole block at once, so it first asks which of
 * the day's sessions it is for - morning, afternoon, evening, or all of them -
 * with the session it was dropped on already ticked.
 *
 * What is saved is a copy of each exercise, not a reference — editing the
 * catalogue later must not rewrite a day already given to a patient. Edits are
 * local until saved, so a whole week can be laid out and then committed.
 *
 * Saving a day also keeps the calendar's `workout_sessions` in step
 * automatically (see `syncDaySessions`): a session with exercises gets a
 * plain scheduled slot, one emptied of exercises loses it. There is no separate
 * "what time is this?" prompt any more - the slot the physio dropped exercises
 * into already says that; a specific time or notes can still be added
 * afterwards from the calendar.
 */

'use client';

import React, { Fragment, useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
  Dumbbell,
  Edit2,
  GripVertical,
  List,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from '@/components/icons';
import type { RegistryPatient } from '@/lib/patients/registry';
import { NOT_ASSESSED } from '@/shared/patient';
import { PageHeader, PrimaryButton } from '../ui';
import type { Workout } from '@/lib/rehab/workouts';
import {
  DEFAULT_HOLD_SECONDS,
  describePrescription,
  formatMMSS,
  maskMMSS,
  parseTimeToSeconds,
  readMeasure,
} from '@/lib/rehab/prescription';
import type { ProgramExercise, RehabProgram, SessionRequests } from '@/lib/rehab/programs';
import type { ProgramTemplate } from '@/lib/rehab/templates';
import type { ProgramState, WeekState } from '@/app/dashboard/workout-actions';
import { ALL_TIME_OF_DAY, type SessionTimeOfDay } from '@/lib/rehab/sessionTiming';

const SLOT_LABELS: Record<SessionTimeOfDay, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

/**
 * Whether each day is split into Morning / Afternoon / Evening tabs. Off: a day
 * is one list - everything it holds, whichever session it was saved in - and
 * whatever is added goes into the morning session, with no "which session?"
 * question for a template. Turning it back on restores the tabs as they were.
 */
const SHOW_SESSIONS = true;

/**
 * The sessions offered in the planner: morning and evening, matching the
 * first assessment's choice. Afternoon still exists in the data, so a day that
 * already holds afternoon exercises shows an Afternoon tab too - nothing saved
 * is ever hidden.
 */
const PLANNER_SLOTS: SessionTimeOfDay[] = ['morning', 'evening'];

function slotsForDay(day: DaySlots): SessionTimeOfDay[] {
  return ALL_TIME_OF_DAY.filter((t) => PLANNER_SLOTS.includes(t) || (day[t]?.length ?? 0) > 0);
}

/** "Morning", "Morning and Evening", "Morning, Afternoon and Evening". */
function slotList(slots: SessionTimeOfDay[]): string {
  const names = slots.map((slot) => SLOT_LABELS[slot]);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] ?? '';
}

/* ---------- dates ---------- */

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** YYYY-MM-DD in local time, so a day never slips across the timezone line. */
function key(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function addDays(d: Date, n: number): Date {
  const next = new Date(d);
  next.setDate(next.getDate() + n);
  return next;
}

/** The Monday on or before `d`. Clinic weeks start on Monday. */
function weekStart(d: Date): Date {
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  // getDay() is 0 on Sunday, which belongs to the week that began six days ago.
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/* ---------- local plan ---------- */

type Row = ProgramExercise;

/** One day's rows, by time-of-day slot. A slot with nothing assigned is absent. */
type DaySlots = Partial<Record<SessionTimeOfDay, Row[]>>;

/** date -> slots. A date with nothing assigned in any slot is absent. */
type Plan = Record<string, DaySlots>;

let counter = 0;
function newInstanceId(exerciseId: string): string {
  counter += 1;
  return `${exerciseId}-${Date.now().toString(36)}-${counter}`;
}

/** A catalogue entry becomes a row ready to prescribe. */
function toRow(ex: Workout): Row {
  return {
    instanceId: newInstanceId(ex.exerciseId),
    exerciseId: ex.exerciseId,
    name: ex.name,
    muscle: ex.muscle,
    position: ex.position ?? '',
    sets: 3,
    reps: 10,
    useReps: true,
    useTime: false,
    notes: '',
    image: ex.image ?? '',
  };
}

/** Rows go back as requests; the server re-reads the catalogue itself. */
const toRequests = (rows: Row[]) =>
  rows.map((r) => ({
    exerciseId: r.exerciseId,
    instanceId: r.instanceId,
    sets: r.sets,
    reps: r.reps,
    useReps: r.useReps,
    useTime: r.useTime,
    timeLimit: r.timeLimit,
    notes: r.notes,
  }));

/**
 * What a row actually prescribes, as one comparable string.
 *
 * Only the measure in use counts. The server stores just that measure, so a
 * saved reps-only row comes back with no `timeLimit` while the row still on
 * screen may carry a stale one - comparing the raw fields would leave the day
 * showing "unsaved" forever.
 */
function shapeOf(row: Row): string {
  const { useReps, useTime } = readMeasure(row);
  return [
    row.exerciseId,
    row.sets,
    useReps ? (row.reps ?? null) : null,
    useTime ? (row.timeLimit ?? null) : null,
    row.notes,
  ].join('|');
}

/** Two sessions match when the same exercises are prescribed the same way, in order. */
function sameRows(a: Row[], b: Row[]): boolean {
  return a.length === b.length && a.every((row, i) => shapeOf(row) === shapeOf(b[i]));
}

/** Two days match when every one of their sessions matches. */
function sameDay(a: DaySlots, b: DaySlots): boolean {
  return ALL_TIME_OF_DAY.every((slot) => sameRows(a[slot] ?? [], b[slot] ?? []));
}

/** Rows as stored, tolerating days written before sets and reps existed. */
function toRows(exercises: ProgramExercise[], slot: string): Row[] {
  return exercises.map((e, i) => ({
    ...e,
    instanceId: e.instanceId || `${e.exerciseId}-stored-${slot}-${i}`,
    sets: typeof e.sets === 'number' ? e.sets : 3,
    reps: typeof e.reps === 'number' ? e.reps : 10,
    notes: e.notes ?? '',
  }));
}

/**
 * A stored day's sessions, tolerating days written before sessions existed.
 *
 * A day saved before the per-time-of-day split has `sessions: {}` and
 * everything in the flat `exercises` list instead; that whole list is shown
 * as the morning session so it stays editable rather than disappearing.
 */
function storedSessions(program: RehabProgram | undefined): DaySlots {
  if (!program) return {};

  const hasSplit = ALL_TIME_OF_DAY.some((slot) => (program.sessions?.[slot]?.length ?? 0) > 0);
  if (!hasSplit) {
    return program.exercises.length ? { morning: toRows(program.exercises, 'morning') } : {};
  }

  const result: DaySlots = {};
  for (const slot of ALL_TIME_OF_DAY) {
    const exercises = program.sessions?.[slot];
    if (exercises?.length) result[slot] = toRows(exercises, slot);
  }
  return result;
}

/** A day's sessions as the requests `assign` expects - every slot present, so an untouched one is not wiped. */
function toSessionRequests(day: DaySlots): SessionRequests {
  const sessions: SessionRequests = {};
  for (const slot of ALL_TIME_OF_DAY) sessions[slot] = toRequests(day[slot] ?? []);
  return sessions;
}

/* ---------- what is being dragged ---------- */

type Drag =
  | { kind: 'exercise'; exerciseId: string }
  | { kind: 'template'; templateId: string }
  | { kind: 'row'; from: string; fromSlot: SessionTimeOfDay; instanceId: string };

const CATEGORY_TEXT: Record<string, string> = {
  beginner: 'text-sr-green',
  intermediate: 'text-sr-blue',
  advanced: 'text-sr-purple',
};

export function RehabProgramView({
  patients,
  initialPatientId,
  embedded = false,
  uploads,
  catalogue,
  templates,
  loadWeek,
  assign,
  needsAssessment = [],
}: {
  /** Already scoped by the server to this physiotherapist's caseload. */
  patients: RegistryPatient[];
  /** Selected on arrival, e.g. from a patient's page; must be one of `patients`. */
  initialPatientId?: string;
  /**
   * Inside a patient's own page: no patient picker and no page header, just a
   * slim bar with the week and the save button. Pass `initialPatientId`.
   */
  embedded?: boolean;
  /**
   * What the patient recorded, for marking each day: when (ISO) and which
   * exercises. Only on a patient's own page, where there is one patient.
   */
  uploads?: { at: string; exercises: { id: string; name: string }[] }[];
  catalogue: Workout[];
  templates: ProgramTemplate[];
  loadWeek: (patientId: string, dates: string[]) => Promise<WeekState>;
  assign: (patientId: string, date: string, sessions: SessionRequests) => Promise<ProgramState>;
  /**
   * Patients still waiting for their first assessment. Choosing one shows a
   * prompt to book it instead of the week: no program before the assessment
   * (the server refuses one too).
   */
  needsAssessment?: string[];
}) {
  const [patientId, setPatientId] = useState(initialPatientId);
  const [patientSearch, setPatientSearch] = useState('');
  const [start, setStart] = useState(() => weekStart(new Date()));
  const [plan, setPlan] = useState<Plan>({});
  /** What is on the server, so a changed day can be told from an untouched one. */
  const [saved, setSaved] = useState<Plan>({});
  const [tab, setTab] = useState<'exercises' | 'templates'>('exercises');
  const [search, setSearch] = useState('');
  const [muscle, setMuscle] = useState('all');
  const [status, setStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingDate, setSavingDate] = useState<string | null>(null);
  /** `${date}:${slot}` of the session currently being dragged over. */
  const [over, setOver] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ date: string; slot: SessionTimeOfDay; row: Row } | null>(null);
  /** The row a refused duplicate points at, flashed briefly so it is findable. */
  const [highlight, setHighlight] = useState<{ date: string; slot: SessionTimeOfDay; exerciseId: string } | null>(
    null
  );
  /** A template dropped on a day, waiting for the physio to pick its sessions. */
  const [pendingTemplate, setPendingTemplate] = useState<
    { date: string; slot: SessionTimeOfDay; templateId: string } | null
  >(null);
  /** Which of a day's three sessions is showing, per date - stacking all three made every column too tall to scan. */
  const [activeSlot, setActiveSlot] = useState<Record<string, SessionTimeOfDay>>({});
  const [, startTransition] = useTransition();
  /** A navigation (sidebar link, patient switch, week switch) waiting on an unsaved day. */
  const [pendingNav, setPendingNav] = useState<{ run: () => void } | null>(null);
  const router = useRouter();

  // A ref, not state: the payload must be readable inside the drop handler
  // without waiting for a re-render.
  const dragging = useRef<Drag | null>(null);
  const weekGridRef = useRef<HTMLDivElement>(null);
  const todayCardRef = useRef<HTMLDivElement>(null);

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(start, i)),
    [start]
  );
  const dateKeys = useMemo(() => days.map(key), [days]);

  /** Recorded exercises by the browser's own date, each with its time and part of the day. */
  const recordedByDate = useMemo(() => {
    const byDate = new Map<string, Recorded[]>();
    for (const u of uploads ?? []) {
      const at = new Date(u.at);
      if (Number.isNaN(at.getTime())) continue;
      const date = key(at);
      const hour = at.getHours();
      const part: DayPart = hour < 12 ? 'Morning' : hour < 17 ? 'Afternoon' : 'Evening';
      const time = `${String(hour).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
      const list = byDate.get(date) ?? [];
      for (const ex of u.exercises) list.push({ id: ex.id, name: ex.name, time, part });
      byDate.set(date, list.sort((a, b) => a.time.localeCompare(b.time)));
    }
    return byDate;
  }, [uploads]);
  const todayKey = useMemo(() => key(new Date()), []);
  const patient = patients.find((p) => p.uid === patientId);
  /** The chosen patient has not had their first assessment, so nothing can be planned yet. */
  const blocked = !!patient && needsAssessment.includes(patient.uid);

  const visiblePatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) => p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)
    );
  }, [patients, patientSearch]);

  /** Muscle groups come from the catalogue itself, not a fixed list. */
  const muscleGroups = useMemo(
    () => [...new Set(catalogue.map((e) => e.muscle).filter(Boolean))].sort(),
    [catalogue]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalogue.filter((e) => {
      if (muscle !== 'all' && e.muscle !== muscle) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.muscle.toLowerCase().includes(q) ||
        (e.position ?? '').toLowerCase().includes(q) ||
        e.exerciseId.toLowerCase().includes(q)
      );
    });
  }, [catalogue, search, muscle]);

  const load = useCallback(
    (dates: string[]) => {
      if (!patientId) {
        setPlan({});
        setSaved({});
        return;
      }

      let cancelled = false;
      setLoading(true);
      setStatus(null);

      loadWeek(patientId, dates)
        .then((result) => {
          if (cancelled) return;
          if (!result.ok) {
            setStatus({ ok: false, message: result.message });
            return;
          }
          const next: Plan = {};
          for (const date of dates) {
            const day = storedSessions(result.week?.[date]);
            if (Object.keys(day).length) next[date] = day;
          }
          setPlan(next);
          setSaved(next);
        })
        .catch(() => {
          if (!cancelled) setStatus({ ok: false, message: 'Could not load that week.' });
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });

      return () => {
        cancelled = true;
      };
    },
    [patientId, loadWeek]
  );

  useEffect(() => load(dateKeys), [load, dateKeys]);

  // Bring today's column into view whenever the week or the patient changes -
  // later weekdays otherwise sit off-screen to the right. A week without today
  // (navigated away) starts from Monday.
  useEffect(() => {
    const grid = weekGridRef.current;
    if (!grid) return;
    const today = todayCardRef.current;
    grid.scrollTo({ left: today ? Math.max(0, today.offsetLeft - grid.offsetLeft) : 0 });
  }, [start, patientId]);

  // The highlight is a nudge, not a mode: it clears itself.
  useEffect(() => {
    if (!highlight) return;
    const timer = setTimeout(() => setHighlight(null), 2500);
    return () => clearTimeout(timer);
  }, [highlight]);

  const dirty = useMemo(
    () => dateKeys.filter((d) => !sameDay(plan[d] ?? {}, saved[d] ?? {})),
    [dateKeys, plan, saved]
  );

  /** Warn before closing or reloading the tab with a day still unsaved. */
  useEffect(() => {
    if (!dirty.length) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty.length]);

  /**
   * Catch clicks on any in-app link (the sidebar, "All patients", etc.) while
   * a day is unsaved, so the physio is asked to save or discard before the
   * page they're planning disappears from under them.
   */
  useEffect(() => {
    if (!dirty.length) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.target === '_blank' || a.hasAttribute('download') || a.origin !== window.location.origin) return;
      e.preventDefault();
      e.stopPropagation();
      const href = a.getAttribute('href') || `${a.pathname}${a.search}${a.hash}`;
      setPendingNav({ run: () => router.push(href) });
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [dirty.length, router]);

  /** Runs `run` at once, or - with a day unsaved - asks to save or discard first. */
  const guardedNav = (run: () => void) => {
    if (dirty.length) setPendingNav({ run });
    else run();
  };

  const weekTotal = dateKeys.reduce(
    (sum, d) => sum + ALL_TIME_OF_DAY.reduce((s, slot) => s + (plan[d]?.[slot]?.length ?? 0), 0),
    0
  );

  /* ---------- editing one session ---------- */

  const setSlot = (date: string, slot: SessionTimeOfDay, rows: Row[]) =>
    setPlan((p) => {
      const day = { ...(p[date] ?? {}) };
      if (rows.length) day[slot] = rows;
      else delete day[slot];

      const next = { ...p };
      if (Object.keys(day).length) next[date] = day;
      else delete next[date];
      return next;
    });

  const clearDay = (date: string) =>
    setPlan((p) => {
      const next = { ...p };
      delete next[date];
      return next;
    });

  /** True when this session already prescribes that exercise. */
  const alreadyInDay = (date: string, slot: SessionTimeOfDay, exerciseId: string) =>
    (plan[date]?.[slot] ?? []).some((r) => r.exerciseId === exerciseId);

  const addExercise = (date: string, slot: SessionTimeOfDay, exerciseId: string) => {
    const ex = catalogue.find((e) => e.exerciseId === exerciseId);
    if (!ex) return;

    if (alreadyInDay(date, slot, exerciseId)) {
      setStatus({
        ok: false,
        message: `${ex.name} is already in the ${SLOT_LABELS[slot]} session on ${date}. Change its sets and reps there instead.`,
      });
      // Draw the eye to the row they already have.
      setHighlight({ date, slot, exerciseId });
      return;
    }

    setStatus(null);
    setSlot(date, slot, [...(plan[date]?.[slot] ?? []), toRow(ex)]);
  };

  /** Adds a template's exercises to each chosen session of one day. */
  const applyTemplate = (date: string, slots: SessionTimeOfDay[], templateId: string) => {
    const template = templates.find((t) => t.id === templateId);
    if (!template || !slots.length) return;

    // Resolve through the catalogue so an exercise deleted since the template
    // was made is skipped rather than saved as a broken row.
    const resolved = template.exercises
      .map((t) => catalogue.find((e) => e.exerciseId === t.exerciseId))
      .filter((e): e is Workout => Boolean(e));

    if (!resolved.length) {
      setStatus({ ok: false, message: `"${template.name}" has no exercises left in the catalogue.` });
      return;
    }

    // Applying a template tops up each session rather than duplicating what is
    // already prescribed there.
    let added = 0;
    let skipped = 0;
    const filled: SessionTimeOfDay[] = [];
    for (const slot of slots) {
      const missing = resolved.filter((e) => !alreadyInDay(date, slot, e.exerciseId));
      skipped += resolved.length - missing.length;
      if (!missing.length) continue;
      added += missing.length;
      filled.push(slot);
      setSlot(date, slot, [...(plan[date]?.[slot] ?? []), ...missing.map(toRow)]);
    }

    if (!added) {
      setStatus({
        ok: false,
        message: `Every exercise in "${template.name}" is already in the ${slotList(slots)} session${
          slots.length === 1 ? '' : 's'
        } on ${date}.`,
      });
      return;
    }

    // Show a session that just got the template, so the physio sees it land.
    setActiveSlot((p) => ({ ...p, [date]: filled[0] }));
    setStatus({
      ok: true,
      message: `Added "${template.name}" to ${slotList(filled)} (${added} exercise${added === 1 ? '' : 's'}).${
        skipped ? ` ${skipped} already there.` : ''
      }`,
    });
  };

  const removeRow = (date: string, slot: SessionTimeOfDay, instanceId: string) =>
    setSlot(date, slot, (plan[date]?.[slot] ?? []).filter((r) => r.instanceId !== instanceId));

  const moveRow = (
    fromDate: string,
    fromSlot: SessionTimeOfDay,
    toDate: string,
    toSlot: SessionTimeOfDay,
    instanceId: string
  ) => {
    if (fromDate === toDate && fromSlot === toSlot) return;
    const row = (plan[fromDate]?.[fromSlot] ?? []).find((r) => r.instanceId === instanceId);
    if (!row) return;

    if (alreadyInDay(toDate, toSlot, row.exerciseId)) {
      setStatus({
        ok: false,
        message: `${row.name} is already in the ${SLOT_LABELS[toSlot]} session on ${toDate}, so it was left where it was.`,
      });
      setHighlight({ date: toDate, slot: toSlot, exerciseId: row.exerciseId });
      return;
    }

    setStatus(null);
    setPlan((p) => {
      const next = { ...p };

      const fromDay = { ...(p[fromDate] ?? {}) };
      const rest = (fromDay[fromSlot] ?? []).filter((r) => r.instanceId !== instanceId);
      if (rest.length) fromDay[fromSlot] = rest;
      else delete fromDay[fromSlot];
      if (Object.keys(fromDay).length) next[fromDate] = fromDay;
      else delete next[fromDate];

      const toDay = { ...(next[toDate] ?? {}) };
      toDay[toSlot] = [...(toDay[toSlot] ?? []), { ...row, instanceId: newInstanceId(row.exerciseId) }];
      next[toDate] = toDay;
      return next;
    });
  };

  const saveEdit = (date: string, slot: SessionTimeOfDay, row: Row) => {
    setSlot(
      date,
      slot,
      (plan[date]?.[slot] ?? []).map((r) => (r.instanceId === row.instanceId ? row : r))
    );
    setEditing(null);
  };

  /* ---------- saving ---------- */

  const commit = async (date: string): Promise<ProgramState> => {
    if (!patientId) return { ok: false, message: 'Pick a patient first.' };
    const result = await assign(patientId, date, toSessionRequests(plan[date] ?? {}));
    if (result.ok) {
      const stored = storedSessions(result.program ?? undefined);
      const write = (prev: Plan) => {
        const next = { ...prev };
        if (Object.keys(stored).length) next[date] = stored;
        else delete next[date];
        return next;
      };
      setSaved(write);
      setPlan(write);
    }
    return result;
  };

  const saveDay = (date: string) => {
    if (!patientId) return;

    // Saving assigns every session's exercises for the day in one write and
    // keeps the calendar's scheduled sessions in step automatically (see
    // `syncDaySessions`) - no separate "what time is this?" prompt, since the
    // session the physio edited already says that.
    setSavingDate(date);
    setStatus(null);
    startTransition(async () => {
      try {
        const result = await commit(date);
        setStatus({ ok: result.ok, message: result.message });
      } catch {
        setStatus({ ok: false, message: 'Could not save that day. Please try again.' });
      } finally {
        setSavingDate(null);
      }
    });
  };

  const saveWeek = (onDone?: () => void) => {
    // One day at a time, so a partial failure leaves the rest saved and the
    // message can name the day that failed.
    startTransition(async () => {
      for (const date of dirty) {
        setSavingDate(date);
        try {
          const result = await commit(date);
          if (!result.ok) {
            setStatus({ ok: false, message: `${date}: ${result.message}` });
            setSavingDate(null);
            return;
          }
        } catch {
          setStatus({ ok: false, message: `Could not save ${date}. Please try again.` });
          setSavingDate(null);
          return;
        }
      }
      setSavingDate(null);
      setStatus({ ok: true, message: 'Week saved.' });
      onDone?.();
    });
  };

  /** From the unsaved-changes prompt: drop every local edit, then carry on. */
  const discardAndGo = () => {
    if (!pendingNav) return;
    setPlan(saved);
    pendingNav.run();
    setPendingNav(null);
  };

  /** From the unsaved-changes prompt: save first, then carry on. */
  const saveAndGo = () => {
    if (!pendingNav) return;
    const { run } = pendingNav;
    saveWeek(() => {
      run();
      setPendingNav(null);
    });
  };

  /* ---------- drag plumbing ---------- */

  const beginDrag = (e: React.DragEvent, payload: Drag) => {
    dragging.current = payload;
    e.dataTransfer.effectAllowed = 'copyMove';
    // Firefox refuses to start a drag with nothing on the transfer.
    e.dataTransfer.setData('text/plain', JSON.stringify(payload));
  };

  const dropOn = (e: React.DragEvent, date: string, slot: SessionTimeOfDay) => {
    e.preventDefault();
    setOver(null);

    let payload = dragging.current;
    if (!payload) {
      try {
        payload = JSON.parse(e.dataTransfer.getData('text/plain')) as Drag;
      } catch {
        return;
      }
    }
    dragging.current = null;
    if (!payload) return;

    if (payload.kind === 'exercise') addExercise(date, slot, payload.exerciseId);
    // A template is a whole block - ask which sessions it is for before adding it.
    else if (payload.kind === 'template') {
      if (SHOW_SESSIONS) setPendingTemplate({ date, slot, templateId: payload.templateId });
      else applyTemplate(date, [slot], payload.templateId);
    }
    else moveRow(payload.from, payload.fromSlot, date, slot, payload.instanceId);
  };

  /* ---------- render ---------- */

  const initials = (name: string) =>
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?';

  const weekLabel = days[0].toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });
  const segment = (active: boolean) =>
    `flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition-colors ${
      active ? 'bg-white text-sr-ink shadow-sm' : 'text-sr-muted hover:text-sr-ink'
    }`;
  const field =
    'w-full rounded-lg border border-sr-control bg-white px-3 py-2 text-sm text-sr-ink outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20';

  return (
    <div>
      {embedded ? (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[15px] font-semibold text-sr-ink">
            Weekly plan <span className="text-[13px] font-normal text-sr-muted">· week of {weekLabel}</span>
          </p>
          {!blocked && (
            <PrimaryButton onClick={() => saveWeek()} disabled={!dirty.length || Boolean(savingDate)}>
              {savingDate ? 'Saving…' : dirty.length ? `Save program (${dirty.length})` : 'Saved'}
            </PrimaryButton>
          )}
        </div>
      ) : (
      <PageHeader
        title={patient ? patient.name : 'Programs'}
        description={
          patient
            ? `Program · week of ${weekLabel}${patient.email ? ` · ${patient.email}` : ''}`
            : 'Pick a patient to plan their week'
        }
        action={
          patient && !blocked ? (
            <PrimaryButton onClick={() => saveWeek()} disabled={!dirty.length || Boolean(savingDate)}>
              {savingDate ? 'Saving…' : dirty.length ? `Save week (${dirty.length})` : 'Saved'}
            </PrimaryButton>
          ) : undefined
        }
      />
      )}

      <div>
        {status && (
          <div
            className={`fixed right-6 top-6 z-50 cursor-pointer rounded-lg px-4 py-3 text-sm text-white shadow-lg ${
              status.ok ? 'bg-sr-dark' : 'bg-sr-red'
            }`}
            onClick={() => setStatus(null)}
            role="status"
          >
            {status.message}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
          {/* Left: patients, then the exercise library */}
          <div className="grid gap-4 lg:sticky lg:top-0">
            {!embedded && (
            <section className="rounded-xl border border-sr-line bg-white p-3">
              <h2 className="mb-2 flex items-center gap-2 px-1 text-[15px] font-semibold text-sr-ink">
                <Users size={16} className="text-sr-primary" />
                Patients ({visiblePatients.length})
              </h2>
              <div className="relative mb-2">
                <Search size={14} className="absolute left-2.5 top-2.5 text-sr-muted" />
                <input
                  type="text"
                  placeholder="Search patients"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  className={`${field} py-1.5 pl-8 text-[13px]`}
                />
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {visiblePatients.length === 0 ? (
                  <p className="py-4 text-center text-xs text-sr-muted">
                    {patients.length ? 'No patients found' : 'No patients are assigned to you yet.'}
                  </p>
                ) : (
                  visiblePatients.map((p) => {
                    const isSelected = p.uid === patientId;
                    return (
                      <button
                        type="button"
                        key={p.uid}
                        onClick={() => guardedNav(() => setPatientId(p.uid))}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                          isSelected ? 'bg-sr-primary-soft' : 'hover:bg-sr-shelf'
                        }`}
                      >
                        <span
                          className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold ${
                            isSelected ? 'bg-sr-primary text-white' : 'bg-sr-purple-soft text-sr-purple'
                          }`}
                        >
                          {initials(p.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span
                            className={`block truncate text-[13px] ${
                              isSelected ? 'font-semibold text-sr-primary-hover' : 'font-medium text-sr-ink'
                            }`}
                          >
                            {p.name}
                          </span>
                          <span className="block truncate text-[11px] text-sr-muted">
                            {/* The app records no condition, so most patients have
                                none yet - their email tells them apart instead. */}
                            {p.condition && p.condition !== NOT_ASSESSED ? p.condition : p.email || 'No condition recorded'}
                          </span>
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </section>
            )}

            {patient && !blocked && (
              <section className="rounded-2xl border border-sr-line bg-white p-4 shadow-sm">
                <h2 className="mb-3 flex items-center gap-2 px-0.5 text-[15px] font-semibold text-sr-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sr-primary-soft text-sr-primary">
                    <Dumbbell size={15} />
                  </span>
                  Exercise library
                </h2>
                <div className="mb-3 flex items-center rounded-lg bg-sr-page p-1">
                  <button type="button" onClick={() => setTab('exercises')} className={segment(tab === 'exercises')}>
                    <Search size={13} /> Exercises
                  </button>
                  <button type="button" onClick={() => setTab('templates')} className={segment(tab === 'templates')}>
                    <List size={13} /> Templates
                    {templates.length > 0 && (
                      <span className="rounded-full bg-sr-primary-soft px-1.5 text-[10px] font-bold text-sr-primary-hover">
                        {templates.length}
                      </span>
                    )}
                  </button>
                </div>

                {tab === 'exercises' ? (
                  <>
                    <input
                      type="text"
                      placeholder="Search exercises"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      className={`${field} mb-2`}
                    />
                    <select value={muscle} onChange={(e) => setMuscle(e.target.value)} className={`${field} mb-3`}>
                      <option value="all">All muscle groups</option>
                      {muscleGroups.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>

                    <div className="max-h-[26rem] space-y-2 overflow-y-auto">
                      {catalogue.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-sr-control bg-sr-shelf py-6 text-center">
                          <p className="text-xs font-medium text-sr-muted">No exercises yet</p>
                          <p className="mt-1 text-xs text-sr-muted">A doctor adds them in the Exercise library</p>
                        </div>
                      ) : filtered.length === 0 ? (
                        <p className="py-4 text-center text-xs text-sr-muted">No exercises match that search.</p>
                      ) : (
                        filtered.map((ex) => (
                          <div
                            key={ex.exerciseId}
                            draggable
                            onDragStart={(e) => beginDrag(e, { kind: 'exercise', exerciseId: ex.exerciseId })}
                            title="Drag onto a day"
                            className="group flex cursor-move items-center gap-2.5 rounded-xl border border-sr-line bg-white px-2.5 py-2 shadow-sm transition-all hover:-translate-y-0.5 hover:border-sr-primary/40 hover:bg-sr-primary-soft/40 hover:shadow-md"
                          >
                            {ex.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={ex.image}
                                alt=""
                                className="h-10 w-10 flex-shrink-0 rounded-lg border border-sr-line object-contain"
                              />
                            ) : (
                              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-sr-page text-sm font-bold text-sr-muted">
                                {ex.name.charAt(0)}
                              </span>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-sr-ink">{ex.name}</p>
                              <p className="truncate text-xs text-sr-muted">
                                {ex.muscle}
                                {ex.position ? ` · ${ex.position}` : ''}
                              </p>
                            </div>
                            <GripVertical
                              size={14}
                              className="flex-shrink-0 text-sr-control opacity-0 transition-opacity group-hover:opacity-100"
                            />
                          </div>
                        ))
                      )}
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mb-3 text-xs text-sr-muted">Drag a template onto a day to assign it to {patient.name}.</p>
                    {templates.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-sr-control bg-sr-shelf py-6 text-center">
                        <p className="text-xs font-medium text-sr-muted">No saved templates</p>
                        <p className="mt-1 text-xs text-sr-muted">Create one in Program templates</p>
                      </div>
                    ) : (
                      <div className="max-h-[32rem] space-y-2 overflow-y-auto">
                        {templates.map((t) => (
                          <div
                            key={t.id}
                            draggable
                            onDragStart={(e) => beginDrag(e, { kind: 'template', templateId: t.id })}
                            className="group flex cursor-move items-center gap-2.5 rounded-xl border border-sr-line bg-white px-3 py-2.5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-sr-primary/40 hover:bg-sr-primary-soft/40 hover:shadow-md"
                            title={`${t.category.toUpperCase()} - ${t.exercises.length} exercises`}
                          >
                            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-sr-page">
                              <List size={15} className={CATEGORY_TEXT[t.category] ?? 'text-sr-muted'} />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold text-sr-ink">{t.name}</p>
                              <p className="truncate text-xs text-sr-muted">
                                <span className={`font-semibold capitalize ${CATEGORY_TEXT[t.category] ?? ''}`}>
                                  {t.category}
                                </span>{' '}
                                · {t.exercises.length} exercise{t.exercises.length === 1 ? '' : 's'}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}
          </div>

          {/* Right: the week */}
          {!patient ? (
            <div className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-dashed border-sr-control bg-white p-12 text-center">
              <Calendar size={48} className="mb-3 text-sr-control" />
              <h3 className="text-lg font-semibold text-sr-ink">Select a patient</h3>
              <p className="mt-1 text-sm text-sr-muted">
                {patients.length
                  ? 'Pick a patient from the list to plan their week'
                  : 'No patients are assigned to you yet. A doctor assigns patients from their patient list.'}
              </p>
            </div>
          ) : blocked ? (
            <div className="flex min-h-[400px] flex-col items-center justify-center rounded-xl border border-dashed border-sr-control bg-white p-12 text-center">
              <Calendar size={48} className="mb-3 text-sr-control" />
              <h3 className="text-lg font-semibold text-sr-ink">First assessment needed</h3>
              <p className="mt-1 max-w-md text-sm text-sr-muted">
                {patient.name} has just joined. Complete their first assessment - condition, injured side and
                baseline - before assigning a program.
              </p>
              <Link
                href={`/dashboard/physio/calendar?schedule=${encodeURIComponent(patient.uid)}`}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-sr-primary-hover"
              >
                <Plus size={16} /> Create first assessment
              </Link>
            </div>
          ) : (
            <section className="min-w-0 rounded-2xl border border-sr-line bg-white p-4 shadow-sm">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold text-sr-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sr-primary-soft text-sr-primary">
                    <Calendar size={15} />
                  </span>
                  Weekly plan
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => guardedNav(() => setStart((st) => addDays(st, -7)))}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-sr-control bg-white text-sr-body hover:bg-sr-shelf"
                    aria-label="Previous week"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <span className="min-w-[10rem] text-center text-sm font-semibold text-sr-ink">
                    Week of {weekLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => guardedNav(() => setStart((st) => addDays(st, 7)))}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-sr-control bg-white text-sr-body hover:bg-sr-shelf"
                    aria-label="Next week"
                  >
                    <ChevronRight size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => guardedNav(() => setStart(weekStart(new Date())))}
                    className="rounded-md px-2 py-1 text-sm font-semibold text-sr-primary hover:bg-sr-shelf"
                  >
                    Today
                  </button>
                </div>
              </div>

              <div ref={weekGridRef} className="week-grid overflow-x-auto pb-2">
                <div className={uploads ? 'min-w-[760px] space-y-2' : 'grid min-w-[840px] grid-cols-7 gap-2'}>
                  {uploads && (
                    // One row per day: the date and its plan, then what was uploaded in each part of the day.
                    <div className="grid grid-cols-[minmax(230px,1.3fr)_1fr_1fr_1fr] gap-2 px-1 text-[11px] font-semibold text-sr-muted">
                      <span>Date · plan</span>
                      {PARTS.map((part) => (
                        <span key={part}>
                          <span className={`rounded-full px-1.5 py-0.5 ${PART_TONE[part]}`}>{part}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {days.map((day) => {
                    const date = key(day);
                    const daySlots = plan[date] ?? {};
                    const dayTotal = ALL_TIME_OF_DAY.reduce((s, slot) => s + (daySlots[slot]?.length ?? 0), 0);
                    const isToday = date === todayKey;
                    const changed = dirty.includes(date);

                    return (
                      <div
                        key={date}
                        ref={isToday ? todayCardRef : null}
                        className={`flex flex-col rounded-xl border bg-sr-shelf shadow-sm transition-shadow hover:shadow-md ${
                          isToday ? 'border-sr-primary/50 ring-1 ring-sr-primary/20' : 'border-sr-line'
                        } ${changed ? 'ring-1 ring-sr-amber/40' : ''}`}
                      >
                        <div
                          className={`flex items-baseline justify-between gap-1 rounded-t-xl px-2.5 pb-1.5 pt-2 ${
                            isToday ? 'bg-sr-primary-soft/60' : ''
                          }`}
                        >
                          <span className={`text-sm font-semibold ${isToday ? 'text-sr-primary' : 'text-sr-ink'}`}>
                            {DAY_SHORT[day.getDay()]}{' '}
                            <span className="text-xs font-normal text-sr-muted">{day.getDate()}</span>
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${
                              changed
                                ? 'bg-sr-amber-soft text-sr-amber'
                                : dayTotal
                                  ? 'bg-sr-control/40 text-sr-muted'
                                  : 'text-sr-muted'
                            }`}
                          >
                            {changed ? 'Unsaved' : dayTotal ? `${dayTotal} exercise${dayTotal === 1 ? '' : 's'}` : 'Rest'}
                          </span>
                        </div>

                        {(() => {
                          // Open on the morning, unless only the evening has exercises.
                          const slot = SHOW_SESSIONS
                            ? activeSlot[date] ??
                              (!daySlots.morning?.length && daySlots.evening?.length ? 'evening' : 'morning')
                            : 'morning';
                          // Each row with the session it is saved in, so edits and removals reach it there.
                          const rows = (SHOW_SESSIONS ? [slot] : ALL_TIME_OF_DAY).flatMap((s) =>
                            (daySlots[s] ?? []).map((row) => ({ slot: s, row }))
                          );
                          const dropKey = `${date}:${slot}`;

                          return (
                            <div className="flex-1 p-1.5">
                              {/* Session tabs - one visible at a time, so the column stays scannable. */}
                              {SHOW_SESSIONS && (
                              <div className="flex items-center gap-0.5 rounded-md bg-sr-page p-0.5">
                                {slotsForDay(daySlots).map((t) => {
                                  const count = daySlots[t]?.length ?? 0;
                                  const isActive = t === slot;
                                  return (
                                    <button
                                      key={t}
                                      type="button"
                                      onClick={() => setActiveSlot((p) => ({ ...p, [date]: t }))}
                                      className={`flex min-w-0 flex-1 items-center justify-center gap-0.5 rounded px-0.5 py-1 text-[10px] font-semibold transition-colors ${
                                        isActive ? 'bg-white text-sr-ink shadow-sm' : 'text-sr-muted hover:text-sr-ink'
                                      }`}
                                      title={`${SLOT_LABELS[t]}${count ? ` (${count})` : ''}`}
                                    >
                                      <span className="truncate">{SLOT_LABELS[t]}</span>
                                      {count > 0 && (
                                        <span
                                          className={`flex-shrink-0 rounded-full px-1 text-[9px] ${
                                            isActive ? 'bg-sr-primary-soft text-sr-primary-hover' : 'bg-sr-control/60 text-sr-muted'
                                          }`}
                                        >
                                          {count}
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                              )}

                              <div
                                onDragOver={(e) => {
                                  e.preventDefault();
                                  setOver(dropKey);
                                }}
                                onDragLeave={() => setOver((d) => (d === dropKey ? null : d))}
                                onDrop={(e) => dropOn(e, date, slot)}
                                className={`${SHOW_SESSIONS ? 'mt-1.5' : ''} min-h-[220px] rounded-md p-1 transition-colors ${
                                  over === dropKey ? 'bg-sr-primary-soft ring-2 ring-sr-primary/30' : ''
                                }`}
                              >
                                {rows.length === 0 ? (
                                  <div className="flex h-[200px] flex-col items-center justify-center text-center text-sr-muted">
                                    <p className="text-xs">
                                      {SHOW_SESSIONS ? `No ${SLOT_LABELS[slot].toLowerCase()} session` : 'No exercises'}
                                    </p>
                                    <p className="mt-1 flex items-center gap-1 text-[11px]">
                                      <Plus size={12} /> Drop exercises here
                                    </p>
                                  </div>
                                ) : (
                                  <div className="max-h-[420px] space-y-1.5 overflow-y-auto">
                                    {rows.map(({ slot: rowSlot, row }) => (
                                      <Fragment key={row.instanceId}>
                                      <div
                                        draggable
                                        onDragStart={(e) =>
                                          beginDrag(e, { kind: 'row', from: date, fromSlot: rowSlot, instanceId: row.instanceId })
                                        }
                                        className={`group relative cursor-move overflow-hidden rounded-lg border bg-white py-2 pl-3 pr-2 shadow-sm transition-shadow hover:shadow-md ${
                                          highlight?.date === date &&
                                          highlight?.slot === rowSlot &&
                                          highlight?.exerciseId === row.exerciseId
                                            ? 'border-sr-amber ring-2 ring-sr-amber-soft'
                                            : 'border-sr-line'
                                        }`}
                                      >
                                        <span className="absolute inset-y-0 left-0 w-1 bg-sr-primary/70" aria-hidden="true" />
                                        <p className="text-[13px] font-semibold leading-snug text-sr-ink">{row.name}</p>
                                        <p className="text-xs text-sr-muted">
                                          {describePrescription(row)}
                                          {row.position ? ` · ${row.position}` : ''}
                                        </p>
                                        {row.notes && (
                                          <p className="mt-1 line-clamp-2 text-[11px] text-sr-muted">{row.notes}</p>
                                        )}
                                        <div className="mt-1.5 flex gap-1">
                                          <button
                                            type="button"
                                            onClick={() => setEditing({ date, slot: rowSlot, row })}
                                            className="rounded p-1 text-sr-muted hover:bg-sr-shelf hover:text-sr-ink"
                                            title="Edit sets, reps and hold time"
                                            aria-label={`Edit ${row.name}`}
                                          >
                                            <Edit2 size={13} />
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => removeRow(date, rowSlot, row.instanceId)}
                                            className="rounded p-1 text-sr-muted hover:bg-sr-red-soft hover:text-sr-red"
                                            title="Remove exercise"
                                            aria-label={`Remove ${row.name}`}
                                          >
                                            <Trash2 size={13} />
                                          </button>
                                        </div>
                                      </div>
                                      </Fragment>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })()}

                        <div className="flex gap-1 px-1.5 pb-1.5">
                          <button
                            type="button"
                            onClick={() => saveDay(date)}
                            disabled={!changed || savingDate === date}
                            className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1.5 text-xs font-semibold transition-colors ${
                              changed
                                ? 'bg-sr-primary text-white shadow-sm hover:bg-sr-primary-hover'
                                : 'border border-sr-line bg-white text-sr-muted'
                            }`}
                          >
                            {savingDate === date ? 'Saving…' : changed ? 'Save day' : (
                              <>
                                <Check size={12} /> Saved
                              </>
                            )}
                          </button>
                          {dayTotal > 0 && (
                            <button
                              type="button"
                              onClick={() => clearDay(date)}
                              className="rounded-md border border-sr-line bg-white px-2 py-1.5 text-xs font-semibold text-sr-red hover:bg-sr-red-soft"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <p className="mt-3 text-[13px] text-sr-muted">
                {loading ? 'Loading…' : `${weekTotal} exercise${weekTotal === 1 ? '' : 's'} this week`}
              </p>
            </section>
          )}
        </div>

        {/* Which sessions a dropped template goes into */}
        {pendingTemplate && (
          <TemplateSessionsModal
            date={pendingTemplate.date}
            initialSlot={pendingTemplate.slot}
            template={templates.find((t) => t.id === pendingTemplate.templateId)}
            counts={plan[pendingTemplate.date] ?? {}}
            onCancel={() => setPendingTemplate(null)}
            onConfirm={(slots) => {
              applyTemplate(pendingTemplate.date, slots, pendingTemplate.templateId);
              setPendingTemplate(null);
            }}
          />
        )}

        {/* Edit one prescribed exercise */}
        {editing && (
          <EditExerciseModal
            date={editing.date}
            slot={editing.slot}
            row={editing.row}
            onCancel={() => setEditing(null)}
            onSave={saveEdit}
          />
        )}

        {/* A day is unsaved and the physio is trying to leave - ask first, rather
            than silently dropping the plan they just laid out. */}
        {pendingNav && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
              <div className="mb-3 flex items-center gap-3">
                <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-sr-amber-soft text-sr-amber">
                  <AlertTriangle size={20} />
                </span>
                <h3 className="text-lg font-bold text-sr-ink">Unsaved changes</h3>
              </div>
              <p className="mb-6 text-sm text-sr-muted">
                {dirty.length === 1
                  ? 'One day in this week has exercises that have not been saved yet.'
                  : `${dirty.length} days in this week have exercises that have not been saved yet.`}{' '}
                Save them, or discard, before leaving.
              </p>
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={saveAndGo}
                  disabled={Boolean(savingDate)}
                  className="flex items-center justify-center gap-1.5 rounded-lg bg-sr-primary py-2.5 text-sm font-semibold text-white hover:bg-sr-primary-hover disabled:opacity-60"
                >
                  {savingDate ? 'Saving…' : 'Save and continue'}
                </button>
                <button
                  type="button"
                  onClick={discardAndGo}
                  disabled={Boolean(savingDate)}
                  className="rounded-lg border-2 border-sr-control py-2.5 text-sm font-semibold text-sr-red hover:bg-sr-red-soft disabled:opacity-60"
                >
                  Discard changes
                </button>
                <button
                  type="button"
                  onClick={() => setPendingNav(null)}
                  disabled={Boolean(savingDate)}
                  className="rounded-lg py-2 text-sm font-semibold text-sr-muted hover:bg-sr-shelf disabled:opacity-60"
                >
                  Keep editing
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Asks which of a day's sessions a dropped template is for. */
function TemplateSessionsModal({
  date,
  initialSlot,
  template,
  counts,
  onCancel,
  onConfirm,
}: {
  date: string;
  /** The session it was dropped on, ticked to start with. */
  initialSlot: SessionTimeOfDay;
  template: ProgramTemplate | undefined;
  /** The day as planned now, to show what each session already holds. */
  counts: DaySlots;
  onCancel: () => void;
  onConfirm: (slots: SessionTimeOfDay[]) => void;
}) {
  const offered = slotsForDay(counts);
  const [chosen, setChosen] = useState<SessionTimeOfDay[]>([initialSlot]);
  const allChosen = chosen.length === offered.length;
  // Kept in the day's order, whichever order they were ticked in.
  const toggle = (slot: SessionTimeOfDay) =>
    setChosen((c) => offered.filter((t) => (t === slot ? !c.includes(t) : c.includes(t))));
  const dayLabel = new Date(`${date}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-xl font-bold text-sr-ink">Which session?</h3>
          <button
            type="button"
            onClick={onCancel}
            className="text-gray-400 transition-colors hover:text-gray-600"
            aria-label="Close"
          >
            <X size={24} />
          </button>
        </div>
        <p className="mb-5 text-sm text-sr-muted">
          Add &ldquo;{template?.name ?? 'Template'}&rdquo;
          {template ? ` (${template.exercises.length} exercise${template.exercises.length === 1 ? '' : 's'})` : ''} to{' '}
          {dayLabel}.
        </p>

        <label className="mb-2 flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-sr-control px-3 py-2.5 hover:bg-sr-shelf">
          <input
            type="checkbox"
            checked={allChosen}
            onChange={() => setChosen(allChosen ? [] : [...offered])}
            className="h-4 w-4 rounded border-sr-control text-sr-primary focus:ring-sr-primary/30"
          />
          <span className="text-sm font-semibold text-sr-ink">Select all sessions</span>
        </label>

        <div className="mb-6 space-y-2">
          {offered.map((slot) => {
            const checked = chosen.includes(slot);
            const already = counts[slot]?.length ?? 0;
            return (
              <label
                key={slot}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border-2 px-3 py-2.5 transition-colors ${
                  checked ? 'border-sr-primary bg-sr-primary-soft' : 'border-sr-control hover:bg-sr-shelf'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(slot)}
                  className="h-4 w-4 rounded border-sr-control text-sr-primary focus:ring-sr-primary/30"
                />
                <span className={`flex-1 text-sm font-semibold ${checked ? 'text-sr-primary-hover' : 'text-sr-body'}`}>
                  {SLOT_LABELS[slot]}
                </span>
                <span className="text-xs text-sr-muted">
                  {already ? `${already} exercise${already === 1 ? '' : 's'} already` : 'Empty'}
                </span>
              </label>
            );
          })}
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-lg border-2 border-sr-control py-2.5 font-medium text-sr-body hover:bg-sr-shelf"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onConfirm(chosen)}
            disabled={!chosen.length}
            className="flex-1 rounded-lg bg-sr-primary py-2.5 font-medium text-white hover:bg-sr-primary-hover disabled:opacity-50"
          >
            {chosen.length ? `Add to ${chosen.length} session${chosen.length === 1 ? '' : 's'}` : 'Pick a session'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Its own component so the draft resets whenever a different row is opened. */
function EditExerciseModal({
  date,
  slot,
  row,
  onCancel,
  onSave,
}: {
  date: string;
  slot: SessionTimeOfDay;
  row: Row;
  onCancel: () => void;
  onSave: (date: string, slot: SessionTimeOfDay, row: Row) => void;
}) {
  const initial = readMeasure(row);
  const [sets, setSets] = useState(row.sets);
  const [reps, setReps] = useState(row.reps);
  const [useReps, setUseReps] = useState(initial.useReps);
  const [useTime, setUseTime] = useState(initial.useTime);
  const [timeStr, setTimeStr] = useState(formatMMSS(row.timeLimit ?? DEFAULT_HOLD_SECONDS));
  const [notes, setNotes] = useState(row.notes);

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-xl font-bold text-sr-ink">Edit Exercise</h3>
          <button
            type="button"
            onClick={onCancel}
            className="text-gray-400 hover:text-gray-600 transition-colors"
            aria-label="Close"
          >
            <X size={24} />
          </button>
        </div>

        <div className="flex items-center gap-3 mb-6 p-3 bg-sr-shelf rounded-lg">
          {row.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={row.image} alt={row.name} className="w-16 h-16 rounded object-contain flex-shrink-0" />
          ) : (
            <div className="w-16 h-16 rounded bg-gray-200 flex items-center justify-center flex-shrink-0">
              <span className="text-xl font-bold text-sr-muted">{row.name.charAt(0)}</span>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="font-bold text-sr-ink truncate">{row.name}</div>
            <div className="text-sm text-sr-muted">
              {row.muscle}
              {row.position ? ` · ${row.position}` : ''}
            </div>
          </div>
        </div>

        {/* Measure by: counted reps, a held time, or both. Sets apply either
            way, so they are not one of the choices. The last ticked box is
            disabled rather than silently refusing the click - a row with no
            measure is not a prescription. */}
        <div className="mb-4">
          <span className="block text-sm font-medium text-sr-body mb-2">Measure by</span>
          <div className="flex gap-2">
            {([
              { key: 'reps', label: 'Reps', checked: useReps, other: useTime, set: setUseReps },
              { key: 'time', label: 'Time', checked: useTime, other: useReps, set: setUseTime },
            ] as const).map(({ key, label, checked, other, set }) => {
              const last = checked && !other;
              return (
                <label
                  key={key}
                  title={last ? 'Keep at least one measure' : undefined}
                  className={`flex-1 flex items-center gap-2 px-3 py-2.5 rounded-lg border-2 transition-colors ${
                    checked ? 'border-sr-primary bg-sr-primary-soft' : 'border-sr-control hover:bg-sr-shelf'
                  } ${last ? 'cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={last}
                    onChange={() => set((v) => !v)}
                    className="h-4 w-4 rounded border-sr-control text-sr-primary focus:ring-sr-primary/30 disabled:opacity-60"
                  />
                  <span className={`text-sm font-semibold ${checked ? 'text-sr-primary-hover' : 'text-sr-body'}`}>
                    {label}
                  </span>
                </label>
              );
            })}
          </div>
        </div>

        <div className={`grid gap-3 mb-6 ${useReps && useTime ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <div>
            <label className="block text-sm font-medium text-sr-body mb-2">Sets</label>
            <input
              type="number"
              min="1"
              max="20"
              value={sets}
              onChange={(e) => setSets(parseInt(e.target.value, 10) || 1)}
              className="w-full px-2 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary"
            />
          </div>

          {useReps && (
            <div>
              <label className="block text-sm font-medium text-sr-body mb-2">Reps</label>
              <input
                type="number"
                min="1"
                max="200"
                value={reps}
                onChange={(e) => setReps(parseInt(e.target.value, 10) || 1)}
                className="w-full px-2 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary"
              />
            </div>
          )}

          {useTime && (
            <div>
              <label className="block text-sm font-medium text-sr-body mb-2">
                {useReps ? 'Hold' : 'Time'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="mm:ss"
                value={timeStr}
                onChange={(e) => setTimeStr(maskMMSS(e.target.value))}
                onBlur={() => setTimeStr(formatMMSS(parseTimeToSeconds(timeStr)))}
                className="w-full px-2 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary"
              />
              {useReps && (
                <span className="block text-[11px] text-sr-muted text-center mt-1">per rep</span>
              )}
            </div>
          )}
        </div>

        <div className="mb-6">
          <label className="block text-sm font-medium text-sr-body mb-2">Notes (optional)</label>
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value.slice(0, 500))}
            rows={3}
            placeholder="Anything the patient should know about this exercise"
            className="w-full px-3 py-2 text-black border-2 border-sr-control rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary text-sm"
          />
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-lg border-2 border-sr-control text-sr-body font-medium hover:bg-sr-shelf"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onSave(date, slot, {
                ...row,
                sets,
                useReps,
                useTime,
                // Carry only the measure in use, so the row on screen matches
                // what the server will store for it.
                reps: useReps ? reps : undefined,
                timeLimit: useTime ? Math.max(1, parseTimeToSeconds(timeStr)) : undefined,
                notes,
              })
            }
            className="flex-1 py-2.5 rounded-lg bg-sr-primary text-white font-medium hover:bg-sr-primary-hover"
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- what the patient recorded ---------- */

type DayPart = 'Morning' | 'Afternoon' | 'Evening';
interface Recorded {
  id: string;
  name: string;
  /** HH:MM, the browser's clock. */
  time: string;
  part: DayPart;
}

const PARTS: DayPart[] = ['Morning', 'Afternoon', 'Evening'];

const PART_TONE: Record<DayPart, string> = {
  Morning: 'bg-sr-amber-soft text-sr-amber',
  Afternoon: 'bg-sr-blue-soft text-sr-blue',
  Evening: 'bg-sr-purple-soft text-sr-purple',
};

/** On a planned exercise: each time the patient recorded it. */
function DoneAt({ times }: { times: Recorded[] }) {
  if (!times.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {times.map((t, i) => (
        <span
          key={`${t.time}-${i}`}
          className={`rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold ${PART_TONE[t.part]}`}
          title={`Recorded ${t.part.toLowerCase()} at ${t.time}`}
        >
          ✓ {t.part} · {t.time}
        </span>
      ))}
    </div>
  );
}
