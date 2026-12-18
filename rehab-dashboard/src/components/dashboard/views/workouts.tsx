/**
 * Rehab workouts — the exercise catalogue.
 *
 * The exercise ID is the Firestore document id, so it is editable only in the
 * sense that changing it moves the record; the server handles that and refuses
 * to overwrite an id already in use.
 */

'use client';

import React, { useEffect, useMemo, useState, useTransition } from 'react';
import { ChevronDown, Dumbbell, X } from '@/components/icons';
import { Column, DataTable, PageHeader, PrimaryButton, INK, MUTED } from '../ui';
import type { Workout, WorkoutDraft } from '@/lib/rehab/workouts';
import { POSITIONS, positionLabel } from '@/lib/rehab/positions';
import { CONDITIONS, conditionLabel } from '@/lib/rehab/conditions';
import { MUSCLES, muscleLabel } from '@/lib/rehab/muscles';
import type { WorkoutActionState } from '@/app/dashboard/workout-actions';

const EMPTY: WorkoutDraft = {
  exerciseId: '',
  name: '',
  muscle: '',
  secondaryMuscle: '',
  position: '',
  image: '',
  condition: '',
};

function WorkoutModal({
  open,
  initial,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** Present when editing an existing exercise. */
  initial?: Workout;
  onClose: () => void;
  onSubmit: (draft: WorkoutDraft) => Promise<WorkoutActionState>;
}) {
  const editing = Boolean(initial);
  const [draft, setDraft] = useState<WorkoutDraft>(
    initial
      ? {
          exerciseId: initial.exerciseId,
          name: initial.name,
          muscle: initial.muscle,
          secondaryMuscle: initial.secondaryMuscle,
          position: initial.position,
          image: initial.image,
          condition: initial.condition,
        }
      : EMPTY
  );
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  // A condition already set but not in the fixed list (typed before this was
  // a dropdown, or chosen as custom last time) opens straight into custom mode.
  const [customCondition, setCustomCondition] = useState(
    () => !!draft.condition && !(CONDITIONS as readonly string[]).includes(draft.condition)
  );
  const CUSTOM = '__custom__';

  if (!open) return null;

  const set = (key: keyof WorkoutDraft, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    if (!draft.exerciseId.trim()) return setError('Enter an exercise ID.');
    if (!draft.name.trim()) return setError('Enter the exercise name.');

    startTransition(async () => {
      const result = await onSubmit(draft);
      if (result.ok) onClose();
      else setError(result.message);
    });
  };

  const field = 'w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30';

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl w-full max-w-md shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-sr-line">
          <h2 className="text-lg font-semibold text-sr-ink">
            {editing ? 'Edit Exercise' : 'Add Exercise'}
          </h2>
          <button onClick={onClose} aria-label="Close" className="p-1 hover:bg-sr-shelf rounded text-sr-muted">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="px-6 py-5 space-y-4">
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Exercise ID *</label>
            <input
              value={draft.exerciseId}
              onChange={(e) => set('exerciseId', e.target.value)}
              placeholder="e.g. EX1"
              autoFocus={!editing}
              className={field}
            />
            <p className="text-xs text-gray-400 mt-1">
              Used as the document ID. Letters, numbers, hyphens and underscores.
              {editing && ' Changing it moves the record.'}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Exercise name *</label>
            <input
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Straight Leg Raise"
              className={field}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Position</label>
            <select
              value={draft.position}
              onChange={(e) => set('position', e.target.value)}
              className={field}
            >
              <option value="">Not specified</option>
              {POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {positionLabel(p)}
                </option>
              ))}
            </select>
            <p className="text-xs text-gray-400 mt-1">
              How the patient is positioned while performing it.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Muscle</label>
              <select
                value={draft.muscle}
                onChange={(e) => set('muscle', e.target.value)}
                className={field}
              >
                <option value="">Not specified</option>
                {MUSCLES.map((m) => (
                  <option key={m} value={m}>
                    {muscleLabel(m)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Secondary muscle</label>
              <select
                value={draft.secondaryMuscle}
                onChange={(e) => set('secondaryMuscle', e.target.value)}
                className={field}
              >
                <option value="">Not specified</option>
                {MUSCLES.map((m) => (
                  <option key={m} value={m}>
                    {muscleLabel(m)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Injury / condition</label>
              {customCondition ? (
                <>
                  <input
                    value={draft.condition}
                    onChange={(e) => set('condition', e.target.value)}
                    placeholder="e.g. Meniscus repair"
                    autoFocus
                    className={field}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setCustomCondition(false);
                      set('condition', '');
                    }}
                    className="mt-1 text-xs font-semibold text-sr-primary hover:underline"
                  >
                    Choose from the list instead
                  </button>
                </>
              ) : (
                <select
                  value={draft.condition}
                  onChange={(e) => {
                    if (e.target.value === CUSTOM) {
                      setCustomCondition(true);
                      set('condition', '');
                    } else {
                      set('condition', e.target.value);
                    }
                  }}
                  className={field}
                >
                  <option value="">Not specified</option>
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {conditionLabel(c)}
                    </option>
                  ))}
                  <option value={CUSTOM}>Custom…</option>
                </select>
              )}
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Image URL</label>
            <input
              value={draft.image}
              onChange={(e) => set('image', e.target.value)}
              placeholder="https://…"
              className={field}
            />
            {draft.image.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={draft.image}
                alt=""
                className="mt-2 h-20 w-20 object-contain rounded-lg border border-sr-line"
                onError={(e) => {
                  // A broken URL should look broken, not blank.
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}
          </div>

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 px-4 py-2 border border-sr-line rounded-lg text-sr-body hover:bg-sr-shelf"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-1 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover disabled:opacity-60"
            >
              {pending ? 'Saving…' : editing ? 'Save changes' : 'Add exercise'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function WorkoutsView({
  workouts,
  manage,
}: {
  workouts: Workout[];
  /** Absent for physiotherapists: they read the catalogue, doctors author it. */
  manage?: {
    create: (draft: WorkoutDraft) => Promise<WorkoutActionState>;
    update: (originalId: string, draft: WorkoutDraft) => Promise<WorkoutActionState>;
    remove: (exerciseId: string) => Promise<WorkoutActionState>;
  };
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Workout | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [positionFilter, setPositionFilter] = useState('');

  const visibleWorkouts = useMemo(
    () => (positionFilter ? workouts.filter((w) => w.position === positionFilter) : workouts),
    [workouts, positionFilter]
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const columns: Column<Workout>[] = [
    {
      key: 'image',
      label: '',
      render: (r) =>
        r.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={r.image}
            alt=""
            className="h-10 w-10 object-contain rounded-md border border-sr-line"
            onError={(e) => {
              e.currentTarget.style.visibility = 'hidden';
            }}
          />
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    {
      key: 'exerciseId',
      label: 'Exercise ID',
      sortable: true,
      // Ids are mostly numeric ("1", "2", ...) but a hand-typed one may not
      // be, so sort numerically when every id looks like a number and fall
      // back to plain text order otherwise (sortValue just returns the raw
      // string either way; the numeric `localeCompare` option in DataTable
      // already orders "2" before "10").
      sortValue: (r) => r.exerciseId,
    },
    {
      key: 'name',
      label: 'Exercise',
      sortable: true,
      render: (r) => <span style={{ color: INK, fontWeight: 500 }}>{r.name}</span>,
    },
    {
      key: 'muscle',
      label: 'Muscle',
      render: (r) => (r.muscle ? muscleLabel(r.muscle) : <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>),
    },
    {
      key: 'secondaryMuscle',
      label: 'Secondary muscle',
      render: (r) =>
        r.secondaryMuscle ? (
          muscleLabel(r.secondaryMuscle)
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    {
      key: 'position',
      label: 'Position',
      render: (r) =>
        r.position ? (
          <span className="text-xs px-2 py-0.5 rounded bg-sr-primary-soft text-sr-primary">
            {positionLabel(r.position)}
          </span>
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    {
      key: 'condition',
      label: 'Injury / condition',
      render: (r) =>
        r.condition ? (
          <span className="text-xs px-2 py-0.5 rounded bg-sr-purple-soft text-sr-purple">
            {conditionLabel(r.condition)}
          </span>
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    ...(manage
      ? [{
      key: 'exerciseId',
      label: '',
      align: 'right',
      render: (r: Workout) => (
        <span className="inline-flex items-center gap-2">
          <button
            type="button"
            disabled={busyId === r.exerciseId}
            onClick={() => setEditing(r)}
            className="text-xs font-medium px-2 py-1 rounded text-sr-body hover:bg-sr-shelf disabled:opacity-40"
          >
            Edit
          </button>
          <button
            type="button"
            disabled={busyId === r.exerciseId}
            onClick={() => {
              if (!window.confirm(`Remove ${r.name}?`)) return;
              setBusyId(r.exerciseId);
              manage
                .remove(r.exerciseId)
                .then((result) => setToast(result.message))
                .catch(() => setToast('Something went wrong. Please try again.'))
                .finally(() => setBusyId(null));
            }}
            className="text-xs font-medium px-2 py-1 rounded text-red-600 hover:bg-sr-shelf disabled:opacity-40"
          >
            Delete
          </button>
        </span>
      ),
    } as Column<Workout>]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Rehab Workouts"
        description="The exercise catalogue prescribed to patients."
        action={
          manage ? (
            <PrimaryButton onClick={() => setAdding(true)}>Add exercise</PrimaryButton>
          ) : undefined
        }
      />

      <DataTable
        title="All exercises"
        icon={Dumbbell}
        columns={columns}
        rows={visibleWorkouts}
        searchPlaceholder="Search exercises..."
        emptyMessage={
          manage ? 'No exercises yet. Add the first one.' : 'No exercises yet.'
        }
        filters={
          <div className="relative">
            <select
              value={positionFilter}
              onChange={(e) => setPositionFilter(e.target.value)}
              aria-label="Filter by position"
              className="appearance-none rounded-lg border border-sr-control bg-white py-2 pl-3 pr-8 text-[13px] font-medium text-sr-ink outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20"
            >
              <option value="">All positions</option>
              {POSITIONS.map((p) => (
                <option key={p} value={p}>
                  {positionLabel(p)}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sr-muted"
            />
          </div>
        }
      />

      {manage && (
        <>
      <WorkoutModal
        open={adding}
        onClose={() => setAdding(false)}
        onSubmit={async (draft) => {
          const result = await manage.create(draft);
          if (result.ok) setToast(result.message);
          return result;
        }}
      />

      {editing && (
        <WorkoutModal
          // Remount per exercise so the fields reset between rows.
          key={editing.exerciseId}
          open
          initial={editing}
          onClose={() => setEditing(null)}
          onSubmit={async (draft) => {
            const result = await manage.update(editing.exerciseId, draft);
            if (result.ok) setToast(result.message);
            return result;
          }}
        />
      )}

        </>
      )}

      {toast && (
        <div className="fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 bg-sr-primary text-white">
          {toast}
        </div>
      )}
    </>
  );
}
