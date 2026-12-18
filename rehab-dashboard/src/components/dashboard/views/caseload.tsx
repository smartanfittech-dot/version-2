/**
 * Patients — the physiotherapist's caseload, as the Smartan Rehab wireflow draws it.
 *
 * Status tabs across the top, one row per patient with their sessions and a
 * short summary: a line for each pain alert, then one on how they are keeping
 * up (`caseloadSummary`). Every figure is
 * assigned days against uploaded sessions (`getPhysioCaseload`); where there is
 * nothing behind a cell it shows a dash rather than a number.
 */

'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Activity, AlertTriangle, FileText, Filter, LayoutGrid, List, Plus, Search } from '@/components/icons';
import type { CaseloadRow, CaseloadStatus } from '@/lib/data/overview';
import { dayLabel, patientHref, type CaseloadSummary, type SummaryTone } from '@/lib/caseload/summary';
import { needsAssessment } from '@/lib/caseload/today';
import { Avatar, PageHeader } from '../ui';
import InitialAssessmentModal from '../assessments/InitialAssessmentModal';
import GeneralAssessmentModal from '../assessments/GeneralAssessmentModal';
import { getExercisesAction } from '@/app/dashboard/physio/calendar/actions';
import {
  loadGeneralAssessmentAction,
  uploadGeneralAssessmentDay0Action,
  generalAssessmentPainAction,
  generalAssessmentPerformanceAction,
} from '@/app/dashboard/physio/calendar/general-assessment-actions';

const TABS: ('All' | CaseloadStatus)[] = [
  'All',
  'Needs attention',
  'Off schedule',
  'Not improving',
  'On track',
  'New',
  'Completed',
];

const LAST_SESSION_FILTERS = {
  any: 'Any time',
  week: 'In the last 7 days',
  stale: 'Over 7 days ago',
  never: 'Never',
} as const;
type LastSessionFilter = keyof typeof LAST_SESSION_FILTERS;

const FIELD =
  'rounded-lg border border-sr-control bg-white text-sm text-sr-ink outline-none placeholder:text-sr-muted focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20';
const OUTLINE_BUTTON =
  'inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-3.5 py-2 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf';

/** The filter's name for patients with no condition recorded. */
const NOT_ASSESSED = 'Not assessed';

function localKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** A YYYY-MM-DD key moved by whole days. */
function shiftKey(key: string, days: number) {
  const [y, m, d] = key.split('-').map(Number);
  return localKey(new Date(y, m - 1, d + days));
}

/*
 * The browser's date, read through useSyncExternalStore so the server render
 * (no clock: null) and the first client render agree.
 */
const noSubscribe = () => () => {};
const todayKey = () => localKey(new Date());
const noToday = () => null;

/** "Needs attention" holds every row with an alert, pain or adherence; the other tabs are adherence alone. */
const inTab = (r: CaseloadRow, tab: (typeof TABS)[number]) =>
  tab === 'All' || (tab === 'Needs attention' ? r.summary.tone !== 'calm' : r.status === tab);

const ASSESSMENT_LABEL: Record<NonNullable<CaseloadRow['assessment']>['status'], string> = {
  pending: 'Pending',
  submitted: 'Submitted',
  draft: 'Draft',
  completed: 'Completed',
};
const ASSESSMENT_TONE: Record<NonNullable<CaseloadRow['assessment']>['status'], string> = {
  pending: 'bg-sr-amber-soft text-sr-amber',
  submitted: 'bg-sr-blue-soft text-sr-blue',
  draft: 'bg-yellow-50 text-yellow-800',
  completed: 'bg-sr-green-soft text-sr-green',
};

const ACTION =
  'inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3.5 text-[13px] font-semibold transition-colors';
const SOLID = 'bg-sr-primary text-white hover:bg-sr-primary-hover';
const OUTLINE = 'border border-sr-line bg-white text-sr-primary hover:border-sr-primary/50 hover:bg-sr-primary-soft/40';

/** A row's assessment buttons. They open windows over the list rather than the patient's page. */
function AssessmentActions({
  row,
  onForm,
  onGeneral,
}: {
  row: CaseloadRow;
  onForm: (r: CaseloadRow) => void;
  onGeneral: (r: CaseloadRow) => void;
}) {
  const open = (fn: (r: CaseloadRow) => void) => (e: React.MouseEvent) => {
    e.stopPropagation();
    fn(row);
  };
  if (needsAssessment(row)) {
    return (
      <button
        type="button"
        onClick={open(onForm)}
        className={`ia-start ${ACTION} ${SOLID}`}
      >
        <Plus size={14} className="ia-start-plus" /> Start assessment
      </button>
    );
  }
  return (
    <span className="flex items-center gap-2">
      <button
        type="button"
        onClick={open(onForm)}
        title="Open the patient's conditions: what each one's exam has recorded so far, or add another."
        className={`${ACTION} ${OUTLINE}`}
      >
        <FileText size={14} /> Edit form
      </button>
      {row.assessment?.status === 'completed' && (
        <button
          type="button"
          onClick={open(onGeneral)}
          title="Send exercises for a quick visit with no condition behind it - saved separately from the intake form."
          className={`${ACTION} ${SOLID}`}
        >
          <Activity size={14} /> General Assessment
        </button>
      )}
    </span>
  );
}

/**
 * `initialQuery` opens the list already searched, as the Today page's search box does;
 * `initialAssess` opens that patient's assessment form, as the Today page's Start assessment does.
 */
export function CaseloadView({
  rows,
  initialQuery = '',
  initialAssess = '',
}: {
  rows: CaseloadRow[];
  initialQuery?: string;
  initialAssess?: string;
}) {
  const router = useRouter();
  const today = useSyncExternalStore(noSubscribe, todayKey, noToday);

  const [tab, setTab] = useState<(typeof TABS)[number]>('All');
  const [query, setQuery] = useState(initialQuery);
  const [showFilters, setShowFilters] = useState(false);
  const [condition, setCondition] = useState('all');
  const [lastSession, setLastSession] = useState<LastSessionFilter>('any');
  /** The row whose assessment form is open in the modal, or null when none is. */
  const [formRow, setFormRow] = useState<CaseloadRow | null>(() => rows.find((r) => r.uid === initialAssess) ?? null);
  /** The row whose physical test alone is open in the modal, or null when none is. */
  const [physicalRow, setPhysicalRow] = useState<CaseloadRow | null>(null);
  /** The row just saved or sent from the initial assessment, flashed once. */
  const [flashUid, setFlashUid] = useState<string | null>(null);
  const [view, setView] = useState<'table' | 'cards'>('table');

  const counts = useMemo(() => new Map(TABS.map((t) => [t, rows.filter((r) => inTab(r, t)).length])), [rows]);

  /** Every condition on the caseload, once each (ignoring case), plus "Not assessed" when someone has none. */
  const conditions = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const r of rows) for (const c of r.conditions) if (!byKey.has(c.toLowerCase())) byKey.set(c.toLowerCase(), c);
    const list = [...byKey.values()].sort((a, b) => a.localeCompare(b));
    return rows.some((r) => !r.conditions.length) ? [...list, NOT_ASSESSED] : list;
  }, [rows]);

  /** How many patients have each condition, for the filter's options. */
  const conditionCount = (c: string) =>
    c === NOT_ASSESSED
      ? rows.filter((r) => !r.conditions.length).length
      : rows.filter((r) => r.conditions.some((x) => x.toLowerCase() === c.toLowerCase())).length;

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const weekAgo = today ? shiftKey(today, -7) : null;
    return rows.filter((r) => {
      if (!inTab(r, tab)) return false;
      if (condition !== 'all') {
        // A patient with several conditions matches on any of them.
        const has =
          condition === NOT_ASSESSED
            ? !r.conditions.length
            : r.conditions.some((c) => c.toLowerCase() === condition.toLowerCase());
        if (!has) return false;
      }
      if (lastSession !== 'any') {
        const day = r.lastSession ? localKey(new Date(r.lastSession)) : null;
        if (lastSession === 'never' && day) return false;
        if (lastSession === 'week' && (!day || (weekAgo && day < weekAgo))) return false;
        if (lastSession === 'stale' && (!day || (weekAgo && day >= weekAgo))) return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) || r.code.toLowerCase().includes(q) || r.condition.toLowerCase().includes(q)
      );
    });
  }, [rows, tab, query, condition, lastSession, today]);

  const active = rows.filter((r) => r.status !== 'Completed').length;
  const attention = counts.get('Needs attention') ?? 0;
  const filtersOn = lastSession !== 'any' ? 1 : 0;

  const searchBox = (placeholder: string, className: string) => (
    <label className={`relative block ${className}`}>
      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted" />
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={placeholder}
        className={`${FIELD} w-full py-2 pl-9 pr-3`}
      />
    </label>
  );

  return (
    <div>
      <PageHeader
        title="Patients"
        description={`${active} active · ${attention} need${attention === 1 ? 's' : ''} attention`}
        // Patients can also join with the practice code (Join requests).
        action={
          <div className="flex flex-wrap items-center gap-2">
            {searchBox('Search by name or ID', 'w-full sm:w-64')}
            <Link
              href="/dashboard/physio/patients/new"
              className="inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover"
            >
              <Plus size={15} /> Add patient
            </Link>
          </div>
        }
      />

      {/* Tabs, search and filters */}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1">
          {TABS.map((t) => {
            const selected = tab === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  selected ? 'bg-sr-dark text-white' : 'text-sr-ink hover:bg-sr-shelf'
                }`}
              >
                {t} <span className={selected ? 'text-white' : 'text-sr-body'}>{counts.get(t) ?? 0}</span>
              </button>
            );
          })}
        </div>
        <div className="inline-flex items-center rounded-lg border border-sr-control bg-white p-0.5">
          <button
            type="button"
            onClick={() => {
              setView('table');
              setShowFilters(false);
            }}
            aria-pressed={view === 'table'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors ${
              view === 'table' ? 'bg-sr-dark text-white' : 'text-sr-ink hover:bg-sr-shelf'
            }`}
          >
            <List size={15} /> Table
          </button>
          <button
            type="button"
            onClick={() => {
              setView('cards');
              setShowFilters(false);
            }}
            aria-pressed={view === 'cards'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors ${
              view === 'cards' ? 'bg-sr-dark text-white' : 'text-sr-ink hover:bg-sr-shelf'
            }`}
          >
            <LayoutGrid size={15} /> Cards
          </button>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`${OUTLINE_BUTTON} ${filtersOn ? 'border-sr-primary text-sr-primary' : ''}`}
            aria-expanded={showFilters}
          >
            <Filter size={15} /> Filters{filtersOn ? ` (${filtersOn})` : ''}
          </button>
          {showFilters && (
            <div className="absolute right-0 z-20 mt-2 w-64 space-y-3 rounded-xl border border-sr-line bg-white p-3 shadow-lg">
              <label className="block text-xs font-medium text-sr-muted">
                Last session
                <select
                  value={lastSession}
                  onChange={(e) => setLastSession(e.target.value as LastSessionFilter)}
                  className={`${FIELD} mt-1 w-full px-2.5 py-2`}
                >
                  {Object.entries(LAST_SESSION_FILTERS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {filtersOn > 0 && (
                <button
                  type="button"
                  onClick={() => setLastSession('any')}
                  className="text-xs font-semibold text-sr-primary hover:underline"
                >
                  Clear filters
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* The table */}
      {view === 'table' && (
      <section className="overflow-hidden rounded-xl border border-sr-line bg-white">
        {visible.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-sr-muted">
            {rows.length ? 'No patients match.' : 'No patients assigned to you yet.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] text-sm">
              <thead>
                <tr className="text-left text-xs text-sr-muted">
                  <th className="px-5 py-3 font-semibold">Patient</th>
                  <th className="px-5 py-2 font-semibold">
                    {/* The column's own filter: every condition on the caseload, or all of them. */}
                    <label className="flex items-center gap-2">
                      Condition
                      <select
                        value={condition}
                        onChange={(e) => setCondition(e.target.value)}
                        aria-label="Filter by condition"
                        className={`rounded-md border px-1.5 py-1 text-xs font-semibold outline-none focus:ring-2 focus:ring-sr-primary/20 ${
                          condition !== 'all'
                            ? 'border-sr-primary bg-sr-primary-soft text-sr-primary'
                            : 'border-sr-control bg-white text-sr-ink'
                        }`}
                      >
                        <option value="all">All ({rows.length})</option>
                        {conditions.map((c) => (
                          <option key={c} value={c}>
                            {c} ({conditionCount(c)})
                          </option>
                        ))}
                      </select>
                    </label>
                  </th>
                  <th
                    className="px-5 py-3 font-semibold"
                    title="Start assessment or Edit form opens the initial assessment: the condition, exercises sent to the patient's app, then the workout plan. General Assessment (once assessed) sends exercises with no condition behind them, saved separately."
                  >
                    <span className="flex items-center gap-1.5">
                      <FileText size={14} /> Assessment form
                    </span>
                  </th>
                  <th className="px-5 py-3 font-semibold" title="Sessions logged against days assigned, all time.">
                    Sessions
                  </th>
                  <th
                    className="px-5 py-3 font-semibold"
                    title="From the last 14 days: pain the patient logged, then whether they are exercising. Click a line to open the evidence."
                  >
                    Summary
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr
                    key={r.uid}
                    onClick={() => router.push(patientHref(r.uid))}
                    className={`cursor-pointer border-t border-sr-line transition-colors hover:bg-sr-primary-soft/60 ${r.uid === flashUid ? 'ia-flash' : ''}`}
                  >
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={r.name} photoUrl={r.photoUrl} />
                        <span className="min-w-0">
                          {/* The row opens the patient; the name is its link, for the keyboard and a new tab. */}
                          <Link
                            href={patientHref(r.uid)}
                            onClick={(e) => e.stopPropagation()}
                            className="block truncate font-semibold text-sr-ink hover:underline"
                          >
                            {r.name}
                            {r.age ? ` · ${r.age}` : ''}
                          </Link>
                          <span className="block text-xs text-sr-muted">{r.code}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {r.conditions.length ? (
                        <span className="flex max-w-[16rem] flex-wrap gap-1">
                          {r.conditions.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={(e) => {
                                // Filter to this condition rather than opening the patient.
                                e.stopPropagation();
                                setCondition(conditions.find((x) => x.toLowerCase() === c.toLowerCase()) ?? c);
                              }}
                              title={`Show only ${c}`}
                              className="rounded-full bg-sr-purple-soft px-2 py-0.5 text-xs font-semibold text-sr-purple hover:ring-1 hover:ring-sr-purple/40"
                            >
                              {c}
                            </button>
                          ))}
                        </span>
                      ) : (
                        <span className="block text-sr-muted">{NOT_ASSESSED}</span>
                      )}
                      <span className="block text-xs text-sr-muted">{conditionDetail(r)}</span>
                    </td>
                    <td className="px-5 py-3">
                      {r.assessment && !needsAssessment(r) && (
                        <span className={`mb-1.5 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${ASSESSMENT_TONE[r.assessment.status]}`}>
                          {ASSESSMENT_LABEL[r.assessment.status]}
                        </span>
                      )}
                      <AssessmentActions row={r} onForm={setFormRow} onGeneral={setPhysicalRow} />
                    </td>
                    <td className="px-5 py-3 text-sr-ink">
                      {r.sessionsAssigned ? `${r.sessionsDone} of ${r.sessionsAssigned}` : r.sessionsDone}
                    </td>
                    <td className="w-full max-w-0 px-5 py-3">
                      <Summary summary={r.summary} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      )}

      {/* The cards */}
      {view === 'cards' && (
        visible.length === 0 ? (
          <p className="rounded-xl border border-sr-line bg-white px-4 py-12 text-center text-sm text-sr-muted">
            {rows.length ? 'No patients match.' : 'No patients assigned to you yet.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((r) => (
              <div
                key={r.uid}
                onClick={() => router.push(patientHref(r.uid))}
                className={`cursor-pointer rounded-xl border border-sr-line bg-white p-4 transition-colors hover:border-sr-primary/40 hover:shadow-sm ${r.uid === flashUid ? 'ia-flash' : ''}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-3">
                    <Avatar name={r.name} photoUrl={r.photoUrl} />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-sr-ink">
                        {r.name}
                        {r.age ? ` · ${r.age}` : ''}
                      </span>
                      <span className="block text-xs text-sr-muted">{r.code}</span>
                    </span>
                  </span>
                </div>
                <Summary summary={r.summary} className="mt-3" />

                <div className="mt-3 flex flex-wrap gap-1">
                  {r.conditions.length ? (
                    r.conditions.map((c) => (
                      <span key={c} className="rounded-full bg-sr-purple-soft px-2 py-0.5 text-xs font-semibold text-sr-purple">
                        {c}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-sr-muted">{NOT_ASSESSED}</span>
                  )}
                </div>

                <div className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
                  <div>
                    <p className="text-sr-muted" title="Sessions logged against days assigned, all time.">
                      Sessions
                    </p>
                    <p className="font-semibold text-sr-ink">
                      {r.sessionsAssigned ? `${r.sessionsDone} of ${r.sessionsAssigned}` : r.sessionsDone}
                    </p>
                  </div>
                  <div>
                    <p className="text-sr-muted" title="When they last uploaded a session.">
                      Last session
                    </p>
                    <p className="font-semibold text-sr-ink">{lastSessionLabel(r.lastSession, today)}</p>
                  </div>
                  <div>
                    <p
                      className="text-sr-muted"
                      title="Start assessment or Edit form opens the initial assessment: the condition, exercises sent to the patient's app, then the workout plan. General Assessment (once assessed) sends exercises with no condition behind them, saved separately."
                    >
                      Assessment
                    </p>
                    {r.assessment ? (
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold ${ASSESSMENT_TONE[r.assessment.status]}`}
                      >
                        {ASSESSMENT_LABEL[r.assessment.status]}
                      </span>
                    ) : (
                      <span className="text-sr-muted">{NOT_ASSESSED}</span>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-sr-line pt-3">
                  <AssessmentActions row={r} onForm={setFormRow} onGeneral={setPhysicalRow} />
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* Initial assessment - started or edited straight from the row, without leaving the list. */}
      {formRow && (
        <InitialAssessmentModal
          key={formRow.uid}
          formId={formRow.assessment?.appointmentId || null}
          patientUid={formRow.uid}
          patientName={formRow.name}
          onClose={(changed) => {
            setFormRow(null);
            // Closed for good: a reload must not open it again.
            const url = new URL(window.location.href);
            url.searchParams.delete('assess');
            window.history.replaceState(null, '', url);
            if (!changed) return;
            setFlashUid(formRow.uid);
            router.refresh();
          }}
        />
      )}

      {/* General Assessment Modal - a quick visit with no condition behind it, saved into general_assessment, not intake_forms. */}
      {physicalRow && physicalRow.assessment && (
        <GeneralAssessmentModal
          open
          onClose={() => {
            setPhysicalRow(null);
            router.refresh();
          }}
          appointmentId={physicalRow.assessment.appointmentId}
          patientUid={physicalRow.uid}
          patientName={physicalRow.name}
          onLoad={loadGeneralAssessmentAction}
          onLoadExercises={getExercisesAction}
          onUpload={uploadGeneralAssessmentDay0Action}
          onLoadPain={generalAssessmentPainAction}
          onLoadRecords={generalAssessmentPerformanceAction}
        />
      )}
    </div>
  );
}

/* ---------- cells ---------- */

const SUMMARY_TONE: Record<SummaryTone, string> = {
  pain: 'text-sr-ink',
  attention: 'font-semibold text-sr-amber',
  calm: 'text-sr-muted',
};

/** The row's summary, a line each: the pain figure in red, each line linking to its evidence. */
function Summary({ summary, className = '' }: { summary: CaseloadSummary; className?: string }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      {summary.lines.map((line, i) => (
        <Link
          key={i}
          href={line.href}
          onClick={(e) => e.stopPropagation()}
          className={`flex min-w-0 items-start gap-1.5 hover:underline ${SUMMARY_TONE[line.tone]}`}
        >
          {line.tone !== 'calm' && (
            <AlertTriangle size={14} className={`mt-[3px] shrink-0 ${line.tone === 'pain' ? 'text-sr-red' : ''}`} />
          )}
          <span className="min-w-0">
            {line.parts.map((p, j) =>
              p.pain ? (
                <strong key={j} className="font-bold text-sr-red">
                  {p.text}
                </strong>
              ) : (
                <React.Fragment key={j}>{p.text}</React.Fragment>
              )
            )}
          </span>
        </Link>
      ))}
    </div>
  );
}

function conditionDetail(r: CaseloadRow) {
  if (!r.sessionsAssigned) return 'No program yet';
  if (r.status === 'Completed' && r.lastProgramDay) return `Completed ${dayLabel(r.lastProgramDay)}`;
  if (r.upcoming) return `${r.upcoming} day${r.upcoming === 1 ? '' : 's'} to go`;
  return r.lastProgramDay ? `Nothing scheduled since ${dayLabel(r.lastProgramDay)}` : 'Nothing scheduled yet';
}

function lastSessionLabel(iso: string | null, today: string | null) {
  if (!iso) return '—';
  const at = new Date(iso);
  const key = localKey(at);
  if (today) {
    if (key === today) return 'Today';
    if (key === shiftKey(today, -1)) return 'Yesterday';
  }
  return dayLabel(key);
}
