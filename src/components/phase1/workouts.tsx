/**
 * Rehab workouts — the exercise catalogue.
 *
 * The exercise ID is the Firestore document id, so it is editable only in the
 * sense that changing it moves the record; the server handles that and refuses
 * to overwrite an id already in use.
 */

'use client';

import React, { useEffect, useMemo, useState, useTransition } from 'react';
import ReactPlayer from 'react-player';
import { ChevronLeft, ChevronRight, Dumbbell, Edit2, Trash2, Upload, X } from '@/components/icons';
import { Column, DataTable, PageHeader, PrimaryButton, INK, MUTED } from '@/components/dashboard/ui';
import type { Workout, WorkoutDraft } from '@/lib/phase1/workouts';
import { POSITIONS, positionLabel } from '@/lib/rehab/positions';
import type { UploadState, WorkoutActionState } from '@/app/dashboard/physio/reminder/library-actions';

/** A link this app's own upload just produced — not something to show a physio as a URL to copy or re-paste. */
const isUploadedAsset = (url: string) => url.startsWith('https://firebasestorage.googleapis.com/');

const EMPTY: WorkoutDraft = {
  exerciseId: '',
  name: '',
  muscle: '',
  position: '',
  positionDetail: '',
  condition: '',
  surgery: '',
  category: '',
  dose: '',
  image: '',
  video: '',
};

function WorkoutModal({
  open,
  initial,
  onClose,
  onSubmit,
  upload,
  uploadVideo,
  previewId,
  conditions,
  defaults,
}: {
  /** Prefilled on a new exercise, e.g. the condition tab that is open. */
  defaults?: Partial<WorkoutDraft>;
  /** Existing injuries / conditions, offered as suggestions. */
  conditions: string[];
  open: boolean;
  /** Uploads an image file to Storage and returns its URL. */
  upload?: (form: FormData) => Promise<UploadState>;
  /** Uploads a demo video file to Storage and returns its URL. */
  uploadVideo?: (form: FormData) => Promise<UploadState>;
  /** What a new exercise's id would be for the condition typed so far. */
  previewId?: (condition: string) => Promise<{ ok: boolean; exerciseId: string }>;
  /** Present when editing an existing exercise. */
  initial?: Workout;
  onClose: () => void;
  onSubmit: (draft: WorkoutDraft) => Promise<WorkoutActionState>;
}) {
  const editing = Boolean(initial);
  const [draft, setDraft] = useState<WorkoutDraft>(initial ? { ...initial } : { ...EMPTY, ...defaults });
  const [error, setError] = useState('');
  const [pending, startTransition] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  /** The id a new exercise would get, re-checked as the condition changes. */
  const [nextId, setNextId] = useState('');

  useEffect(() => {
    if (editing || !previewId) return;
    let cancelled = false;
    const t = setTimeout(() => {
      previewId(draft.condition).then((r) => {
        if (!cancelled && r.ok) setNextId(r.exerciseId);
      });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [editing, previewId, draft.condition]);

  const uploadFile = async (file: File | undefined) => {
    if (!file || !upload) return;
    setError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await upload(form);
      if (result.ok && result.url) setDraft((d) => ({ ...d, image: result.url! }));
      else setError(result.message);
    } catch {
      setError('Could not upload that image. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const uploadVideoFile = async (file: File | undefined) => {
    if (!file || !uploadVideo) return;
    setError('');
    setUploadingVideo(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const result = await uploadVideo(form);
      if (result.ok && result.url) setDraft((d) => ({ ...d, video: result.url! }));
      else setError(result.message);
    } catch {
      setError('Could not upload that video. Please try again.');
    } finally {
      setUploadingVideo(false);
    }
  };

  if (!open) return null;

  const set = (key: keyof WorkoutDraft, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const submit = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');

    if (!draft.name.trim()) return setError('Enter the exercise name.');
    if (!editing && draft.exerciseId.trim() && !/^[A-Za-z0-9 _-]{1,64}$/.test(draft.exerciseId.trim())) {
      return setError('Exercise ID may use letters, numbers, spaces, hyphens and underscores only.');
    }

    startTransition(async () => {
      const result = await onSubmit(draft);
      if (result.ok) onClose();
      else setError(result.message);
    });
  };

  const field = 'w-full px-3 py-2 border border-sr-line rounded-lg text-sr-ink focus:outline-none focus:ring-2 focus:ring-sr-primary/30';

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl w-full max-w-lg shadow-xl max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-sr-line">
          <h2 className="text-lg font-semibold text-sr-ink">
            {editing ? 'Edit Exercise' : 'Add Exercise'}
          </h2>
          <button onClick={onClose} aria-label="Close" className="p-1 hover:bg-sr-shelf rounded text-sr-muted">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={submit} className="px-6 py-5 space-y-4 overflow-y-auto">
          {error && (
            <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{error}</p>
          )}

          {editing ? (
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Exercise ID</label>
              <input value={draft.exerciseId} disabled className={`${field} bg-sr-shelf text-sr-muted`} />
              <p className="text-xs text-gray-400 mt-1">Assigned automatically and never changes.</p>
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Exercise ID</label>
              <input
                value={draft.exerciseId}
                onChange={(e) => set('exerciseId', e.target.value)}
                placeholder={nextId || '…'}
                className={field}
              />
              <p className="text-xs text-gray-400 mt-1">
                Leave blank to assign one automatically from the condition below
                {nextId ? ` (next: ${nextId})` : ''}, or type your own - it must be unique.
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Exercise name *</label>
            <input
              value={draft.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Straight Leg Raise"
              autoFocus={!editing}
              className={field}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Injury / condition</label>
              <input
                value={draft.condition}
                onChange={(e) => set('condition', e.target.value)}
                placeholder="e.g. Low back pain"
                list="exercise-conditions"
                className={field}
              />
              <datalist id="exercise-conditions">
                {conditions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Muscle</label>
              <input
                value={draft.muscle}
                onChange={(e) => set('muscle', e.target.value)}
                placeholder="e.g. Knee"
                className={field}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Surgery</label>
            <input
              value={draft.surgery}
              onChange={(e) => set('surgery', e.target.value)}
              placeholder="e.g. ACL reconstruction"
              className={field}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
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
            </div>
            <div>
              <label className="block text-sm font-medium text-sr-body mb-1">Position detail</label>
              <input
                value={draft.positionDetail}
                onChange={(e) => set('positionDetail', e.target.value)}
                placeholder="e.g. Side-lying, Quadruped"
                className={field}
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Type</label>
            <input
              value={draft.category}
              onChange={(e) => set('category', e.target.value)}
              placeholder="e.g. Strength (quadriceps), Mobility, Stretch"
              className={field}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Dose</label>
            <input
              value={draft.dose}
              onChange={(e) => set('dose', e.target.value)}
              placeholder="e.g. 3 x 10, hold 30 s"
              className={field}
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Exercise image</label>
            {upload && (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  uploadFile(e.dataTransfer.files?.[0]);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-sr-line px-3 py-3 hover:border-sr-primary hover:bg-sr-primary-soft/40"
              >
                {draft.image.trim() ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={draft.image}
                    alt=""
                    className="h-16 w-16 flex-shrink-0 object-contain rounded-lg border border-sr-line"
                    onError={(e) => {
                      // A broken URL should look broken, not blank.
                      e.currentTarget.style.visibility = 'hidden';
                    }}
                  />
                ) : (
                  <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-lg bg-sr-shelf text-sr-muted">
                    <Upload size={20} />
                  </span>
                )}
                <span className="min-w-0 text-sm">
                  <span className="block font-medium text-sr-ink">
                    {uploading ? 'Uploading…' : draft.image.trim() ? 'Replace image' : 'Upload image'}
                  </span>
                  <span className="block text-xs text-sr-muted">Click or drop a JPG, PNG, WebP, GIF, SVG, BMP, TIFF or AVIF (max 5 MB)</span>
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml,image/bmp,image/tiff,image/avif"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    uploadFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {upload && isUploadedAsset(draft.image) ? (
              <div className="mt-2 flex items-center justify-between text-xs text-sr-muted">
                <span>Using the uploaded file above.</span>
                <button
                  type="button"
                  onClick={() => set('image', '')}
                  className="font-medium text-sr-primary hover:underline"
                >
                  Use a link instead
                </button>
              </div>
            ) : (
              <input
                value={draft.image}
                onChange={(e) => set('image', e.target.value)}
                placeholder={upload ? "…or paste an image link (if you don't have a local file)" : 'https://…'}
                className={`${field} ${upload ? 'mt-2 text-xs' : ''}`}
              />
            )}
            {!upload && draft.image.trim() && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={draft.image}
                alt=""
                className="mt-2 h-20 w-20 object-contain rounded-lg border border-sr-line"
                onError={(e) => {
                  e.currentTarget.style.display = 'none';
                }}
              />
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-sr-body mb-1">Demo video</label>
            {uploadVideo && (
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  uploadVideoFile(e.dataTransfer.files?.[0]);
                }}
                className="flex cursor-pointer items-center gap-3 rounded-lg border-2 border-dashed border-sr-line px-3 py-3 hover:border-sr-primary hover:bg-sr-primary-soft/40"
              >
                <span className="flex h-16 w-16 flex-shrink-0 items-center justify-center rounded-lg bg-sr-shelf text-sr-muted">
                  <Upload size={20} />
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block font-medium text-sr-ink">
                    {uploadingVideo ? 'Uploading…' : draft.video.trim() ? 'Replace video' : 'Upload video'}
                  </span>
                  <span className="block text-xs text-sr-muted">Click or drop an MP4, WebM or MOV (max 50 MB), or paste a YouTube link below</span>
                </span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  disabled={uploadingVideo}
                  onChange={(e) => {
                    uploadVideoFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {uploadVideo && isUploadedAsset(draft.video) ? (
              <div className="mt-2 flex items-center justify-between text-xs text-sr-muted">
                <span>Using the uploaded file above.</span>
                <button
                  type="button"
                  onClick={() => set('video', '')}
                  className="font-medium text-sr-primary hover:underline"
                >
                  Use a link instead
                </button>
              </div>
            ) : (
              <input
                value={draft.video}
                onChange={(e) => set('video', e.target.value)}
                placeholder={
                  uploadVideo ? "…or paste a YouTube link or video URL (if you don't have a local file)" : 'https://… or a YouTube link'
                }
                className={`${field} ${uploadVideo ? 'mt-2 text-xs' : ''}`}
              />
            )}
            {draft.video.trim() && (
              <div className="mt-2 aspect-video w-full max-w-xs overflow-hidden rounded-lg border border-sr-line bg-black">
                <ReactPlayer url={draft.video} controls width="100%" height="100%" />
              </div>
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
              disabled={pending || uploading}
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
  /** Absent for a read-only view of the catalogue. */
  manage?: {
    upload?: (form: FormData) => Promise<UploadState>;
    uploadVideo?: (form: FormData) => Promise<UploadState>;
    previewId?: (condition: string) => Promise<{ ok: boolean; exerciseId: string }>;
    create: (draft: WorkoutDraft) => Promise<WorkoutActionState>;
    update: (originalId: string, draft: WorkoutDraft) => Promise<WorkoutActionState>;
    remove: (exerciseId: string) => Promise<WorkoutActionState>;
  };
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Workout | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [condition, setCondition] = useState('All');
  const pillsRef = React.useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updatePillScroll = () => {
    const el = pillsRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };

  const scrollPills = (dir: -1 | 1) => {
    const el = pillsRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  // Injuries / conditions in the order the catalogue first lists them.
  const conditions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const w of workouts) {
      const c = w.condition || 'Other';
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return [...counts.entries()];
  }, [workouts]);
  const conditionNames = conditions.map(([c]) => c).filter((c) => c !== 'Other');
  const rows = condition === 'All' ? workouts : workouts.filter((w) => (w.condition || 'Other') === condition);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    updatePillScroll();
    const el = pillsRef.current;
    if (!el) return;
    const onResize = () => updatePillScroll();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [conditions]);

  const columns: Column<Workout>[] = [
    {
      key: 'exerciseId',
      label: 'Exercise ID',
      render: (r) => <span className="text-sm font-medium text-sr-body">{r.exerciseId}</span>,
    },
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
          <span className="flex h-10 w-10 items-center justify-center rounded-md bg-sr-primary-soft text-sm font-bold text-sr-primary">
            {r.name.charAt(0).toUpperCase()}
          </span>
        ),
    },
    {
      key: 'name',
      label: 'Exercise',
      render: (r) => (
        <span className="block min-w-[15rem] max-w-[22rem]">
          <span style={{ color: INK, fontWeight: 600 }}>{r.name}</span>
          <span className="block text-xs text-sr-muted">
            {r.video && (
              <a
                href={r.video}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-sr-primary hover:underline"
              >
                ▶ Video
              </a>
            )}
          </span>
        </span>
      ),
    },
    {
      key: 'condition',
      label: 'Injury / condition',
      render: (r) =>
        r.condition ? (
          <span className="whitespace-nowrap rounded-full bg-sr-purple-soft px-2 py-0.5 text-xs font-semibold text-sr-purple">
            {r.condition}
          </span>
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    {
      key: 'surgery',
      label: 'Surgery',
      render: (r) =>
        r.surgery ? (
          <span className="whitespace-nowrap text-sm text-sr-body">{r.surgery}</span>
        ) : (
          <span style={{ color: MUTED, fontSize: '0.75rem' }}>—</span>
        ),
    },
    {
      key: 'muscle',
      label: 'Muscle',
      render: (r) => <span className="whitespace-nowrap text-sm text-sr-body">{r.muscle || '—'}</span>,
    },
    {
      key: 'category',
      label: 'Type',
      render: (r) => <span className="text-sm text-sr-body">{r.category || '—'}</span>,
    },
    {
      key: 'position',
      label: 'Position',
      render: (r) =>
        r.position || r.positionDetail ? (
          <span className="whitespace-nowrap text-xs px-2 py-0.5 rounded bg-sr-primary-soft text-sr-primary">
            {r.positionDetail || positionLabel(r.position)}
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
        <span className="inline-flex items-center gap-1.5">
          <button
            type="button"
            disabled={busyId === r.exerciseId}
            onClick={() => setEditing(r)}
            className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-sr-control text-sr-body hover:bg-sr-shelf disabled:opacity-40"
          >
            <Edit2 size={13} /> Edit
          </button>
          <button
            type="button"
            disabled={busyId === r.exerciseId}
            onClick={() => {
              if (!window.confirm(`Delete ${r.name}? It is also removed from any template that uses it.`)) return;
              setBusyId(r.exerciseId);
              manage
                .remove(r.exerciseId)
                .then((result) => setToast(result.message))
                .catch(() => setToast('Something went wrong. Please try again.'))
                .finally(() => setBusyId(null));
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40"
          >
            <Trash2 size={13} /> {busyId === r.exerciseId ? 'Deleting…' : 'Delete'}
          </button>
        </span>
      ),
    } as Column<Workout>]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Exercise library"
        description="The exercise catalogue prescribed to patients. Add or upload new exercises here."
        action={
          manage ? (
            <PrimaryButton onClick={() => setAdding(true)}>Add exercise</PrimaryButton>
          ) : undefined
        }
      />

      {conditions.length > 1 && (
        <div className="relative mb-4 flex items-center gap-1">
          {canScrollLeft && (
            <button
              type="button"
              onClick={() => scrollPills(-1)}
              aria-label="Scroll filters left"
              className="z-10 flex h-8 w-8 flex-none items-center justify-center rounded-full border border-sr-line bg-white text-sr-body shadow-sm hover:bg-sr-shelf"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          <div
            ref={pillsRef}
            onScroll={updatePillScroll}
            className="flex flex-nowrap gap-2 overflow-x-auto scroll-smooth scrollbar-none"
          >
            {[['All', workouts.length] as [string, number], ...conditions].map(([c, n]) => (
              <button
                key={c}
                type="button"
                onClick={() => setCondition(c)}
                className={`flex-none whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                  condition === c
                    ? 'bg-sr-dark text-white'
                    : 'border border-sr-line bg-white text-sr-body hover:bg-sr-shelf'
                }`}
              >
                {c} <span className={condition === c ? 'text-white/70' : 'text-sr-muted'}>{n}</span>
              </button>
            ))}
          </div>
          {canScrollRight && (
            <button
              type="button"
              onClick={() => scrollPills(1)}
              aria-label="Scroll filters right"
              className="z-10 flex h-8 w-8 flex-none items-center justify-center rounded-full border border-sr-line bg-white text-sr-body shadow-sm hover:bg-sr-shelf"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      )}

      <DataTable
        title={condition === 'All' ? 'All exercises' : condition}
        icon={Dumbbell}
        columns={columns}
        rows={rows}
        searchPlaceholder="Search exercises..."
        emptyMessage={
          manage ? 'No exercises yet. Add the first one.' : 'No exercises yet.'
        }
      />

      {manage && (
        <>
      {adding && (
      <WorkoutModal
        open
        defaults={
          condition === 'All' || condition === 'Other'
            ? undefined
            : { condition, muscle: workouts.find((w) => w.condition === condition)?.muscle ?? '' }
        }
        upload={manage.upload}
        uploadVideo={manage.uploadVideo}
        previewId={manage.previewId}
        conditions={conditionNames}
        onClose={() => setAdding(false)}
        onSubmit={async (draft) => {
          const result = await manage.create(draft);
          if (result.ok) setToast(result.message);
          return result;
        }}
      />
      )}

      {editing && (
        <WorkoutModal
          // Remount per exercise so the fields reset between rows.
          key={editing.exerciseId}
          open
          initial={editing}
          upload={manage.upload}
          uploadVideo={manage.uploadVideo}
          conditions={conditionNames}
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
