/**
 * Smartan Rehab - Program planner / template helpers
 *
 * The exercise library, templates, clinics and patients now live in Firestore
 * and reach these screens as props - see `getPlannerData` in
 * `src/lib/data/dashboard.ts`. What is left here is the shapes, the muscle
 * group list, and the date/time formatting the editor uses.
 *
 * The portal fetches these from `exercisesApi` + Firebase. Here the library is
 * local and anything the user creates persists to localStorage, so the planner
 * and template builder behave end-to-end without a backend.
 */

export interface LibraryExercise {
  id: string;
  name: string;
  muscle: string;
  muscleKey: string;
  equipment: string;
  image?: string;
}

export interface PlannedExercise extends LibraryExercise {
  instanceId: string;
  sets: number;
  reps: number;
  weight: number;
  notes: string;
  useTime: boolean;
  timeLimit: number; // seconds
}

export interface TemplateExercise extends LibraryExercise {
  instanceId: string;
}

export type TemplateCategory = 'beginner' | 'intermediate' | 'advanced';

export interface ProgramTemplate {
  id: string;
  name: string;
  category: TemplateCategory;
  desc: string;
  tags: string[];
  exercises: TemplateExercise[];
  createdAt: number;
}

export interface PlannerPatient {
  id: string;
  name: string;
  email: string;
  clinicId: string;
  condition: string;
  level: string;
  /** Owning physio. The physio planner is scoped to their own caseload, the
      way the portal's trainer planner was scoped via `restrictAthletes`. */
  physio: string;
}

/** Stands in for "the signed-in physio" until there is a real session profile. */

export const MUSCLE_GROUPS = [
  { key: 'knee', name: 'Knee' },
  { key: 'shoulder', name: 'Shoulder' },
  { key: 'lower-back', name: 'Lower Back' },
  { key: 'hip', name: 'Hip' },
  { key: 'ankle', name: 'Ankle' },
  { key: 'neck', name: 'Neck' },
  { key: 'core', name: 'Core' },
];

/* ---------- time helpers (ported verbatim from the planner) ---------- */

/** "01:30" -> 90. Bare digits are treated as seconds. */
export const parseTimeToSeconds = (str: string): number => {
  const s = String(str ?? '').trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const [m, sec] = s.split(':');
    return (parseInt(m, 10) || 0) * 60 + (parseInt(sec, 10) || 0);
  }
  return parseInt(s, 10) || 0;
};

/** 90 -> "01:30" */
export const formatMMSS = (secs: number): string => {
  const s = Math.max(0, Number(secs) || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

/**
 * Live mask: digits fill mm:ss from the right, so "3" -> 00:03, "30" -> 00:30,
 * "130" -> 01:30, "500" -> 05:00.
 */
export const maskMMSS = (raw: string): string => {
  const digits = String(raw ?? '').replace(/\D/g, '').slice(-4);
  if (!digits) return '';
  const padded = digits.padStart(4, '0');
  return `${padded.slice(0, 2)}:${padded.slice(2)}`;
};

/* ---------- week helpers ---------- */

export interface WeekDay {
  date: string; // YYYY-MM-DD
  dayShort: string;
  isToday: boolean;
}

export const toDateStr = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

/** Monday-first week containing `reference`. */
export function getWeekDates(reference: Date): WeekDay[] {
  const base = new Date(reference);
  const dow = base.getDay(); // 0 = Sunday
  const monday = new Date(base);
  monday.setDate(base.getDate() - (dow === 0 ? 6 : dow - 1));

  const todayStr = toDateStr(new Date());

  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const date = toDateStr(d);
    return {
      date,
      dayShort: d.toLocaleDateString(undefined, { weekday: 'short' }),
      isToday: date === todayStr,
    };
  });
}

export const formatDisplayDate = (dateStr: string): string => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

/* ---------- localStorage persistence ---------- */

export function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode - the UI keeps working from state */
  }
}

export const PLANS_KEY = 'smartan.programPlans';
export const TEMPLATES_KEY = 'smartan.programTemplates';
export const TICKETS_KEY = 'smartan.supportTickets';
