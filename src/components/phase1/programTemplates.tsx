/**
 * Program Templates
 *
 * A port of the org-admin portal's Workout Plan Templates screen
 * (src/components/users/Wishlist.jsx): a stat row, a sticky exercise library
 * on the left, and category tabs over a card grid on the right, with a
 * drag-to-build template editor underneath.
 *
 * Two behaviours from that screen are worth keeping in mind while reading:
 * edits inside the builder are staged locally and written only on Save, so
 * adding six exercises is one write; and closing with unsaved work asks first,
 * because silently dropping it is worse than a prompt.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import {
  Activity, Bookmark, ChevronRight, Dumbbell, Edit2, Eye, FileText, Flame,
  GripVertical, LayoutGrid, List, Plus, Save, Search, Star, Sun, Trash2,
  TrendingUp, Users, X, Zap,
} from '@/components/icons';
import type { Workout } from '@/lib/phase1/workouts';
import type { ProgramTemplate, TemplateCategory, TemplateDraft } from '@/lib/phase1/templates';
import type { TemplateActionState } from '@/app/dashboard/physio/reminder/template-actions';
import { PageHeader, PrimaryButton } from '@/components/dashboard/ui';

const categories: { id: TemplateCategory; name: string; badge: string }[] = [
  { id: 'beginner', name: 'Beginner', badge: 'bg-green-100 text-green-700 border-green-300' },
  { id: 'intermediate', name: 'Intermediate', badge: 'bg-blue-100 text-blue-700 border-blue-300' },
  { id: 'advanced', name: 'Advanced', badge: 'bg-purple-100 text-purple-700 border-purple-300' },
];

// Deterministic icon + tint per template (hashed from its id) so the card grid
// looks varied without storing any style on the template.
const CARD_STYLES = [
  { Icon: Sun, tint: 'bg-sr-primary-soft text-sr-primary' },
  { Icon: Dumbbell, tint: 'bg-blue-50 text-blue-500' },
  { Icon: Zap, tint: 'bg-purple-50 text-purple-500' },
  { Icon: Flame, tint: 'bg-amber-50 text-amber-500' },
  { Icon: Activity, tint: 'bg-teal-50 text-teal-500' },
  { Icon: Star, tint: 'bg-rose-50 text-rose-500' },
];

function styleFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return CARD_STYLES[h % CARD_STYLES.length];
}

// Tag chip palette, cycled per tag.
const TAG_TONES = [
  'bg-sr-primary-soft text-sr-primary',
  'bg-blue-50 text-blue-600',
  'bg-purple-50 text-purple-600',
  'bg-amber-50 text-amber-600',
  'bg-rose-50 text-rose-600',
];

function relativeTime(iso: string | null): string {
  if (!iso) return '';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

type SortBy = 'recent' | 'name' | 'exercises';

export function ProgramTemplatesView({
  templates,
  catalogue,
  manage,
}: {
  templates: ProgramTemplate[];
  catalogue: Workout[];
  manage: {
    create: (draft: TemplateDraft) => Promise<TemplateActionState>;
    update: (id: string, draft: TemplateDraft) => Promise<TemplateActionState>;
    remove: (id: string) => Promise<TemplateActionState>;
  };
}) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory>('beginner');
  const [sortBy, setSortBy] = useState<SortBy>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const [openId, setOpenId] = useState<string | null>(null);
  // Exercise add/remove inside a template is staged locally and only persisted
  // when Save is pressed.
  const [staged, setStaged] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);

  const [showPlanModal, setShowPlanModal] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [modalCategory, setModalCategory] = useState<TemplateCategory>('beginner');

  const [previewId, setPreviewId] = useState<string | null>(null);
  const [draggedExercise, setDraggedExercise] = useState<Workout | null>(null);

  // Local-only UI toggles (not persisted): starred exercises + bookmarked templates.
  const [favExercises, setFavExercises] = useState<Set<string>>(new Set());
  const [bookmarked, setBookmarked] = useState<Set<string>>(new Set());

  // Exercises can be picked before a template exists; creating one then starts
  // with them already in it, which is the common case.
  const [preselected, setPreselected] = useState<string[]>([]);

  const [toast, setToast] = useState('');
  /** A template just created, opened as soon as it arrives in `templates`. */
  const [openWhenReady, setOpenWhenReady] = useState<string | null>(null);
  const builderRef = useRef<HTMLDivElement>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const currentPlan = templates.find((t) => t.id === openId) ?? null;

  // A new template opens in the builder as soon as the page has it - set
  // during render, React's pattern for state that follows a changed prop.
  const arrived = openWhenReady ? templates.find((t) => t.id === openWhenReady) : undefined;
  if (arrived) {
    setOpenWhenReady(null);
    setOpenId(arrived.id);
    setStaged(arrived.exercises.map((e) => e.exerciseId));
    setDirty(false);
  }

  // The builder sits at the top of the page; bring it into view whenever one opens.
  useEffect(() => {
    if (openId) builderRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [openId]);
  const previewPlan = templates.find((t) => t.id === previewId) ?? null;

  const byId = useMemo(() => new Map(catalogue.map((e) => [e.exerciseId, e])), [catalogue]);
  const stagedExercises = useMemo(
    () => staged.flatMap((id) => (byId.has(id) ? [byId.get(id) as Workout] : [])),
    [staged, byId]
  );

  // Pain conditions come from the catalogue itself, so the filter always
  // matches whatever exercises actually exist.
  const conditionGroups = useMemo(
    () => [...new Set(catalogue.map((e) => e.condition).filter(Boolean))],
    [catalogue]
  );

  const filteredExercises = useMemo(() => {
    const q = searchTerm.toLowerCase();
    const list = catalogue.filter(
      (ex) => ex.name.toLowerCase().includes(q) && (selectedMuscle === 'all' || ex.condition === selectedMuscle)
    );
    // Starred exercises float to the top.
    return list.sort(
      (a, b) => (favExercises.has(b.exerciseId) ? 1 : 0) - (favExercises.has(a.exerciseId) ? 1 : 0)
    );
  }, [catalogue, searchTerm, selectedMuscle, favExercises]);

  const placedExercises = templates.reduce((n, t) => n + t.exercises.length, 0);

  const stats = [
    { Icon: FileText, tint: 'bg-sr-primary-soft text-sr-primary', label: 'Total Protocols', value: templates.length, sub: 'Across all levels' },
    { Icon: Dumbbell, tint: 'bg-blue-50 text-blue-500', label: 'Exercise Library', value: catalogue.length, sub: 'Available exercises' },
    { Icon: Users, tint: 'bg-purple-50 text-purple-500', label: 'Exercises in Protocols', value: placedExercises, sub: 'Across all protocols' },
    { Icon: TrendingUp, tint: 'bg-amber-50 text-amber-500', label: 'Avg per Protocol', value: templates.length ? Math.round(placedExercises / templates.length) : 0, sub: 'Exercises each' },
  ];

  /** Derived tags / description / estimated duration, as the portal shows. */
  const enrich = (plan: ProgramTemplate) => {
    const muscles = [...new Set(plan.exercises.map((e) => e.muscle).filter(Boolean))];
    return {
      ...plan,
      tags: muscles.slice(0, 3),
      durationEst: plan.exercises.length * 5, // ~5 min/exercise estimate
      desc: muscles.length ? `Targets ${muscles.slice(0, 3).join(', ')}.` : 'No exercises added yet.',
    };
  };

  const shownPlans = useMemo(() => {
    const list = templates.filter((t) => t.category === selectedCategory).map(enrich);
    if (sortBy === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (sortBy === 'exercises') list.sort((a, b) => b.exercises.length - a.exercises.length);
    else list.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
    return list;
  }, [templates, selectedCategory, sortBy]);

  const catName = (id: TemplateCategory) => categories.find((c) => c.id === id)?.name ?? id;
  const catBadge = (id: TemplateCategory) =>
    categories.find((c) => c.id === id)?.badge ?? 'bg-sr-page text-sr-body';

  const run = (op: () => Promise<TemplateActionState>, after?: (result: TemplateActionState) => void) =>
    startTransition(async () => {
      const result = await op();
      setToast(result.message);
      if (result.ok) after?.(result);
    });

  const openBuilder = (plan: ProgramTemplate) => {
    setOpenId(plan.id);
    setStaged(plan.exercises.map((e) => e.exerciseId));
    setDirty(false);
  };

  // Closing the builder with unsaved edits would silently drop them, so confirm.
  const handleCloseBuilder = () => {
    if (dirty && !window.confirm('Discard unsaved changes to this protocol?')) return;
    setOpenId(null);
    setDirty(false);
  };

  const addExercise = (ex: Workout) => {
    if (staged.includes(ex.exerciseId)) {
      setToast('Exercise already added to this protocol');
      return;
    }
    setStaged((s) => [...s, ex.exerciseId]);
    setDirty(true);
  };

  const removeExercise = (id: string) => {
    setStaged((s) => s.filter((x) => x !== id));
    setDirty(true);
  };

  const handleSaveTemplate = () => {
    if (!currentPlan || !dirty) return;
    run(
      () =>
        manage.update(currentPlan.id, {
          name: currentPlan.name,
          category: currentPlan.category,
          exerciseIds: staged,
        }),
      () => setDirty(false)
    );
  };

  const openCreatePlanModal = () => {
    setRenamingId(null);
    setPlanName('');
    setModalCategory(selectedCategory);
    setShowPlanModal(true);
  };

  const openRenameModal = (plan: ProgramTemplate) => {
    setRenamingId(plan.id);
    setPlanName(plan.name);
    setModalCategory(plan.category);
    setShowPlanModal(true);
  };

  const submitPlanModal = () => {
    if (!planName.trim()) {
      setToast('Please enter a protocol name');
      return;
    }
    if (renamingId) {
      const plan = templates.find((t) => t.id === renamingId);
      run(
        () =>
          manage.update(renamingId, {
            name: planName.trim(),
            category: modalCategory,
            exerciseIds: plan ? plan.exercises.map((e) => e.exerciseId) : [],
          }),
        () => setShowPlanModal(false)
      );
    } else {
      run(
        () =>
          manage.create({
            name: planName.trim(),
            category: modalCategory,
            exerciseIds: preselected,
          }),
        (result) => {
          setShowPlanModal(false);
          setSelectedCategory(modalCategory);
          setPreselected([]);
          // Straight into the new template, to add or remove its exercises.
          if (result.id) {
            if (openId && dirty) setDirty(false);
            setOpenWhenReady(result.id);
          }
        }
      );
    }
  };

  const toggleFav = (id: string) =>
    setFavExercises((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const toggleBookmark = (id: string) =>
    setBookmarked((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div>
      <PageHeader
        title="Program protocols"
        description="Create, organise and reuse exercise protocols across your patients"
        action={
          <PrimaryButton onClick={openCreatePlanModal}>
            <Plus size={16} /> Create protocol
          </PrimaryButton>
        }
      />
      <div className="w-full space-y-4">

        {/* Stat cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {stats.map((s) => (
            <div key={s.label} className="bg-white rounded-xl px-4 py-3.5 shadow-sm border border-sr-line flex items-center gap-3">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${s.tint}`}>
                <s.Icon size={22} />
              </div>
              <div className="min-w-0">
                <p className="text-sm text-sr-muted">{s.label}</p>
                <p className="text-2xl font-bold text-sr-ink leading-tight">{s.value}</p>
                <p className="text-xs text-gray-400">{s.sub}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
          {/* Exercise Library sidebar */}
          <div className="rounded-xl border border-sr-line bg-white p-4 lg:sticky lg:top-0">
            <h2 className="text-lg font-semibold mb-4 text-sr-ink">Exercise Library</h2>
            <div className="relative mb-3">
              <span className="absolute left-3 top-2.5 text-gray-400">
                <Search size={16} />
              </span>
              <input
                type="text"
                placeholder="Search exercises..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full text-black pl-10 pr-4 py-2 border border-sr-line rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-transparent text-sm"
              />
            </div>
            <select
              value={selectedMuscle}
              onChange={(e) => setSelectedMuscle(e.target.value)}
              className="w-full text-black px-3 py-2 mb-4 border border-sr-line rounded-lg focus:ring-2 focus:ring-sr-primary/30 focus:border-transparent text-sm"
            >
              <option value="all">All injuries / conditions</option>
              {conditionGroups.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <div className="space-y-1.5 max-h-[560px] overflow-y-auto pr-1">
              {filteredExercises.map((ex) => (
                <div
                  key={ex.exerciseId}
                  draggable
                  onDragStart={() => setDraggedExercise(ex)}
                  onDragEnd={() => setDraggedExercise(null)}
                  // Dragging is the portal's gesture; clicking does the same
                  // thing, because a drag is awkward on a touchscreen.
                  onClick={() => currentPlan && addExercise(ex)}
                  className="group flex items-center gap-2 p-2 rounded-lg border border-sr-line hover:border-sr-primary/30 hover:bg-sr-shelf cursor-move transition-colors"
                >
                  <span className="text-gray-300 shrink-0"><GripVertical size={16} /></span>
                  {ex.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={ex.image} alt={ex.name} className="w-11 h-11 rounded-md object-contain shrink-0" />
                  ) : (
                    <div className="w-11 h-11 rounded-md bg-sr-page flex items-center justify-center text-sm font-medium text-gray-400 shrink-0">
                      {ex.name.charAt(0)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-sr-ink truncate">{ex.name}</p>
                    {(ex.condition || ex.muscle) && (
                      <span className="inline-block mt-0.5 max-w-full truncate text-[10px] px-1.5 py-0.5 rounded bg-sr-primary-soft text-sr-primary">
                        {ex.condition || ex.muscle}
                      </span>
                    )}
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); toggleFav(ex.exerciseId); }}
                    className="shrink-0 p-1"
                    title="Favorite"
                  >
                    <span className={favExercises.has(ex.exerciseId) ? 'text-amber-400' : 'text-gray-300 hover:text-amber-400'}>
                      <Star size={16} />
                    </span>
                  </button>
                </div>
              ))}
              {filteredExercises.length === 0 && (
                <p className="text-sm text-gray-400 text-center py-6">No exercises match your filters.</p>
              )}
            </div>
          </div>

          {/* Main content */}
          <div className="min-w-0 space-y-4">
            {/* Template builder */}
            {currentPlan && (
              <div ref={builderRef} className="scroll-mt-4 bg-white rounded-xl shadow-sm border border-sr-primary/40 ring-2 ring-sr-primary/10 p-5">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold text-sr-ink">{currentPlan.name}</h2>
                    <span className={`text-xs px-2 py-0.5 rounded border ${catBadge(currentPlan.category)}`}>
                      {catName(currentPlan.category)}
                    </span>
                    <button
                      onClick={() => openRenameModal(currentPlan)}
                      className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg"
                      title="Rename"
                    >
                      <Edit2 size={16} />
                    </button>
                    {dirty && (
                      <span className="text-xs font-medium text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                        Unsaved changes
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleSaveTemplate}
                      disabled={!dirty || pending}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold transition-colors bg-sr-primary text-white hover:bg-sr-primary-hover disabled:bg-gray-100 disabled:text-gray-400 disabled:cursor-not-allowed"
                    >
                      <Save size={16} />
                      {pending ? 'Saving…' : 'Save'}
                    </button>
                    <Link
                      href={`/dashboard/physio/reminder?template=${encodeURIComponent(currentPlan.id)}`}
                      onClick={(e) => {
                        if (dirty && !window.confirm('This protocol has unsaved changes. Leave without saving?')) e.preventDefault();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-semibold border border-sr-line text-sr-ink hover:bg-sr-shelf"
                      title="Pick a patient and assign this protocol"
                    >
                      <Users size={16} /> Assign to a patient
                    </Link>
                    <button onClick={handleCloseBuilder} className="text-gray-400 hover:text-gray-600">
                      <X size={24} />
                    </button>
                  </div>
                </div>
                <p className="text-sm text-sr-muted mb-4">
                  {stagedExercises.length} exercises • click or drag exercises from the library to add them, remove with the bin, then hit Save.
                </p>

                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (draggedExercise) addExercise(draggedExercise);
                    setDraggedExercise(null);
                  }}
                  className={`border-2 border-dashed rounded-lg p-4 transition-all ${
                    draggedExercise ? 'border-sr-primary/50 bg-sr-primary-soft' : 'border-sr-line bg-sr-shelf'
                  }`}
                >
                  {stagedExercises.length === 0 ? (
                    <div className="text-center py-8">
                      <span className="text-gray-400 mx-auto mb-2 block w-fit"><Plus size={40} /></span>
                      <p className="text-sr-muted">Drag exercises here to build this protocol</p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {stagedExercises.map((exercise, idx) => (
                        <div key={exercise.exerciseId} className="flex items-center gap-3 p-2.5 bg-white rounded-lg border border-sr-line">
                          <span className="text-sm font-bold text-gray-400 w-5">{idx + 1}</span>
                          {exercise.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={exercise.image} alt={exercise.name} className="w-10 h-10 rounded object-contain" />
                          ) : (
                            <div className="w-10 h-10 rounded bg-sr-page flex items-center justify-center text-xs text-gray-400">
                              {exercise.name.charAt(0)}
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-sr-ink truncate">{exercise.name}</div>
                            <div className="text-xs text-sr-muted">{exercise.muscle}</div>
                          </div>
                          <button
                            onClick={() => removeExercise(exercise.exerciseId)}
                            className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
            {/* Category tabs + sort + view toggle */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-4 py-2 rounded-lg font-semibold text-sm transition-colors ${
                      selectedCategory === cat.id
                        ? 'bg-sr-primary text-white'
                        : 'bg-white text-sr-body border border-sr-line hover:bg-sr-shelf'
                    }`}
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortBy)}
                  className="text-sm text-sr-body px-3 py-2 border border-sr-line rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
                >
                  <option value="recent">Recently Updated</option>
                  <option value="name">Name (A–Z)</option>
                  <option value="exercises">Most Exercises</option>
                </select>
                <div className="flex border border-sr-line rounded-lg overflow-hidden bg-white">
                  <button
                    onClick={() => setViewMode('grid')}
                    className={`p-2 ${viewMode === 'grid' ? 'bg-sr-primary-soft text-sr-primary' : 'text-gray-400 hover:bg-sr-shelf'}`}
                    title="Grid view"
                  >
                    <LayoutGrid size={16} />
                  </button>
                  <button
                    onClick={() => setViewMode('list')}
                    className={`p-2 ${viewMode === 'list' ? 'bg-sr-primary-soft text-sr-primary' : 'text-gray-400 hover:bg-sr-shelf'}`}
                    title="List view"
                  >
                    <List size={16} />
                  </button>
                </div>
              </div>
            </div>

            {/* Template cards */}
            {shownPlans.length === 0 ? (
              <div className="bg-white rounded-xl border-2 border-dashed border-sr-line px-6 py-7 text-center">
                <span className="text-gray-300 mx-auto mb-2 block w-fit"><FileText size={34} /></span>
                <h3 className="text-base font-semibold text-sr-ink">
                  No {catName(selectedCategory)} protocols yet
                </h3>
                <p className="text-sr-muted text-sm mt-0.5">
                  Pick exercises below, then create a {selectedCategory}-level protocol from them.
                </p>
              </div>
            ) : (
              <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4' : 'space-y-3'}>
                {shownPlans.map((plan) => {
                  const { Icon, tint } = styleFor(plan.id);
                  return (
                    <div
                      key={plan.id}
                      className="bg-white rounded-xl border border-sr-line shadow-sm hover:shadow-md transition-shadow p-4 flex flex-col"
                    >
                      <div className="flex items-start gap-3">
                        <div className={`w-11 h-11 rounded-lg flex items-center justify-center shrink-0 ${tint}`}>
                          <Icon size={20} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-bold text-sr-ink leading-tight">{plan.name}</h3>
                          <p className="text-xs text-sr-muted mt-0.5">
                            {catName(plan.category)} • {plan.exercises.length} Exercises
                            {plan.durationEst > 0 && <> • ~{plan.durationEst} min</>}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            if (!window.confirm(`Delete the protocol "${plan.name}"?`)) return;
                            run(() => manage.remove(plan.id), () => { if (openId === plan.id) setOpenId(null); });
                          }}
                          className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg"
                          title="Delete protocol"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>

                      <p className="text-sm text-sr-body mt-3 line-clamp-2">{plan.desc}</p>

                      {plan.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-3">
                          {plan.tags.map((t, i) => (
                            <span key={t} className={`text-xs px-2 py-0.5 rounded ${TAG_TONES[i % TAG_TONES.length]}`}>
                              {t}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-gray-400 mt-3">
                        {plan.createdAt ? `Updated ${relativeTime(plan.createdAt)}` : 'Not saved yet'}
                      </p>

                      <div className="flex items-center justify-between mt-3 pt-3 border-t border-sr-line">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setPreviewId(plan.id)}
                            className="inline-flex items-center gap-1 text-sm font-medium text-sr-body hover:text-sr-primary px-2 py-1 rounded"
                          >
                            <Eye size={16} /> Preview
                          </button>
                          <button
                            onClick={() => openBuilder(plan)}
                            className="inline-flex items-center gap-1 text-sm font-medium text-sr-body hover:text-sr-primary px-2 py-1 rounded"
                          >
                            <Edit2 size={16} /> Edit
                          </button>
                        </div>
                        <button onClick={() => toggleBookmark(plan.id)} className="p-1.5 rounded hover:bg-sr-shelf" title="Bookmark">
                          <span className={bookmarked.has(plan.id) ? 'text-sr-primary' : 'text-gray-300 hover:text-sr-primary'}>
                            <Bookmark size={16} />
                          </span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Browse the catalogue. Shown when no template is open, so the
                column is never a large empty box - and picking exercises here
                seeds the next template rather than being a dead end. */}
            {!currentPlan && catalogue.length > 0 && (
              <div className="bg-white rounded-xl shadow-sm border border-sr-line p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-sr-ink">Browse exercises</h2>
                    <p className="text-sm text-sr-muted">
                      {preselected.length > 0
                        ? `${preselected.length} selected — create a protocol to save them.`
                        : `${filteredExercises.length} of ${catalogue.length} shown. Select some to start a protocol.`}
                    </p>
                  </div>
                  {preselected.length > 0 && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setPreselected([])}
                        className="text-sm font-medium px-3 py-2 rounded-lg border border-sr-line text-sr-body hover:bg-sr-shelf"
                      >
                        Clear
                      </button>
                      <button
                        onClick={openCreatePlanModal}
                        className="inline-flex items-center gap-1.5 text-sm font-semibold px-4 py-2 rounded-lg bg-sr-primary text-white hover:bg-sr-primary-hover"
                      >
                        <Plus size={16} /> Create protocol with {preselected.length}
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3">
                  {filteredExercises.map((ex) => {
                    const picked = preselected.includes(ex.exerciseId);
                    return (
                      <button
                        key={ex.exerciseId}
                        type="button"
                        onClick={() =>
                          setPreselected((sel) =>
                            sel.includes(ex.exerciseId)
                              ? sel.filter((x) => x !== ex.exerciseId)
                              : [...sel, ex.exerciseId]
                          )
                        }
                        className={`flex items-center gap-3 p-2.5 rounded-lg border text-left transition-colors ${
                          picked
                            ? 'border-sr-primary bg-sr-primary-soft'
                            : 'border-sr-line hover:border-sr-primary/30 hover:bg-sr-shelf'
                        }`}
                      >
                        {ex.image ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={ex.image} alt={ex.name} className="w-14 h-14 rounded-md object-contain shrink-0" />
                        ) : (
                          <div className="w-14 h-14 rounded-md bg-sr-page flex items-center justify-center text-gray-400 shrink-0">
                            {ex.name.charAt(0)}
                          </div>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-sr-ink truncate">{ex.name}</span>
                          <span className="block mt-1">
                            {ex.muscle && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-sr-primary-soft text-sr-primary">
                                {ex.muscle}
                              </span>
                            )}
                            {ex.position && (
                              <span className="text-[10px] text-gray-400 ml-1.5">{ex.position}</span>
                            )}
                            {ex.category && (
                              <span className="text-[10px] text-gray-400 ml-1.5">{ex.category}</span>
                            )}
                          </span>
                        </span>
                        <span className={`shrink-0 ${picked ? 'text-sr-primary' : 'text-gray-300'}`}>
                          {picked ? <Save size={16} /> : <Plus size={16} />}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {filteredExercises.length === 0 && (
                  <p className="text-sm text-gray-400 text-center py-8">
                    No exercises match your filters.
                  </p>
                )}
              </div>
            )}

          </div>
        </div>
      </div>

      {/* Create / rename modal */}
      {showPlanModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl p-6 w-full max-w-md shadow-xl">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-sr-ink">
                {renamingId ? 'Rename Protocol' : 'Create New Protocol'}
              </h3>
              <button onClick={() => setShowPlanModal(false)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-sr-ink mb-2">Protocol Name *</label>
                <input
                  type="text"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && submitPlanModal()}
                  placeholder="e.g., ACL Phase 2"
                  autoFocus
                  className="w-full p-3 border-2 border-sr-line rounded-lg text-sr-ink bg-white font-medium focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary"
                />
                {!renamingId && preselected.length > 0 && (
                  <p className="text-xs text-sr-primary mt-2">
                    Starts with the {preselected.length} exercise
                    {preselected.length === 1 ? '' : 's'} you selected.
                  </p>
                )}
              </div>
              <div>
                <label className="block text-sm font-bold text-sr-ink mb-2">Level</label>
                <select
                  value={modalCategory}
                  onChange={(e) => setModalCategory(e.target.value as TemplateCategory)}
                  className="w-full p-3 border-2 border-sr-line rounded-lg text-sr-ink bg-white font-medium focus:ring-2 focus:ring-sr-primary/30 focus:border-sr-primary"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => setShowPlanModal(false)}
                  className="flex-1 px-4 py-2.5 border border-sr-line rounded-lg text-sr-body font-semibold hover:bg-sr-shelf"
                >
                  Cancel
                </button>
                <button
                  onClick={submitPlanModal}
                  disabled={pending}
                  className="flex-1 px-4 py-2.5 bg-sr-primary text-white rounded-lg font-semibold hover:bg-sr-primary-hover disabled:opacity-60"
                >
                  {pending ? 'Saving…' : renamingId ? 'Save' : 'Create'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Preview modal */}
      {previewPlan && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl w-full max-w-lg max-h-[85vh] overflow-y-auto shadow-xl">
            <div className="flex items-start justify-between p-5 border-b border-sr-line">
              <div>
                <h3 className="text-xl font-bold text-sr-ink">{previewPlan.name}</h3>
                <p className="text-sm text-sr-muted mt-0.5">
                  {catName(previewPlan.category)} • {previewPlan.exercises.length} exercises
                  {previewPlan.exercises.length > 0 && <> • ~{previewPlan.exercises.length * 5} min</>}
                </p>
              </div>
              <button onClick={() => setPreviewId(null)} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>
            <div className="p-5">
              {previewPlan.exercises.length === 0 ? (
                <p className="text-sm text-sr-muted text-center py-8">No exercises in this protocol yet.</p>
              ) : (
                <div className="space-y-2">
                  {previewPlan.exercises.map((ex, idx) => (
                    <div key={ex.exerciseId} className="flex items-center gap-3 p-2.5 rounded-lg border border-sr-line">
                      <span className="text-sm font-bold text-gray-400 w-5">{idx + 1}</span>
                      {ex.image ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={ex.image} alt={ex.name} className="w-10 h-10 rounded object-contain" />
                      ) : (
                        <div className="w-10 h-10 rounded bg-sr-page flex items-center justify-center text-xs text-gray-400">
                          {ex.name.charAt(0)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium text-sr-ink truncate">{ex.name}</div>
                        <div className="text-xs text-sr-muted">{ex.muscle}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="flex gap-3 p-5 border-t border-sr-line">
              <button
                onClick={() => { openBuilder(previewPlan); setPreviewId(null); }}
                className="flex-1 bg-sr-primary text-white py-2.5 rounded-lg hover:bg-sr-primary-hover font-semibold inline-flex items-center justify-center gap-2"
              >
                <Edit2 size={16} /> Edit Protocol
              </button>
              <button
                onClick={() => setPreviewId(null)}
                className="flex-1 border border-sr-line text-sr-body py-2.5 rounded-lg hover:bg-sr-shelf font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 bg-sr-primary text-white">
          {toast}
        </div>
      )}
    </div>
  );
}
