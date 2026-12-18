/**
 * Program Schedule Planner
 *
 * Port of the portal's `components/dashboard/WorkoutSchedule.jsx`: patients
 * sidebar, exercise/template drag source, weekly calendar with per-day drop
 * zones, and the sets/reps/time/weight edit modal.
 *
 * Athlete -> patient, gym -> clinic, workout -> program. There is no API here,
 * so plans persist to localStorage keyed by patient + date.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Role } from '@/config/rbac';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Edit2,
  GripVertical,
  List,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  X,
} from '@/components/icons';
import ExerciseThumb from './ExerciseThumb';
import {
  MUSCLE_GROUPS,
  PLANS_KEY,
  TEMPLATES_KEY,
  formatDisplayDate,
  formatMMSS,
  getWeekDates,
  loadJSON,
  maskMMSS,
  parseTimeToSeconds,
  saveJSON,
  type LibraryExercise,
  type PlannedExercise,
  type PlannerPatient,
  type ProgramTemplate,
  type WeekDay,
} from './program-data';

type PlanMap = Record<string, PlannedExercise[]>; // `${patientId}|${date}` -> exercises

const planKey = (patientId: string, date: string) => `${patientId}|${date}`;

/** Live planner data, loaded from Firestore by the page above this component. */
export interface PlannerData {
  exerciseLibrary: LibraryExercise[];
  templates: ProgramTemplate[];
  clinics: { id: string; name: string }[];
  patients: PlannerPatient[];
  /** The signed-in physiotherapist's name; empty for a doctor. */
  currentPhysio: string;
}

export default function ProgramPlanner({ role, data }: { role: Role; data: PlannerData }) {
  const {
    exerciseLibrary: EXERCISE_LIBRARY,
    templates: SEED_TEMPLATES,
    clinics: PLANNER_CLINICS,
    patients: PLANNER_PATIENTS,
    currentPhysio: CURRENT_PHYSIO,
  } = data;

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMuscle, setSelectedMuscle] = useState('all');
  const [sidebarTab, setSidebarTab] = useState<'exercises' | 'templates'>('exercises');
  const [plan, setPlan] = useState<PlanMap>({});
  const [templates, setTemplates] = useState<ProgramTemplate[]>([]);
  const [draggedExercise, setDraggedExercise] = useState<LibraryExercise | null>(null);
  const [draggedTemplate, setDraggedTemplate] = useState<ProgramTemplate | null>(null);
  const [saveStatus, setSaveStatus] = useState<{ kind: 'saved' | 'error'; text: string } | null>(null);
  const [selectedPatient, setSelectedPatient] = useState<PlannerPatient | null>(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [selectedClinic, setSelectedClinic] = useState(PLANNER_CLINICS[0].id);
  const [currentWeekStart, setCurrentWeekStart] = useState<Date | null>(null);
  const [weekDates, setWeekDates] = useState<WeekDay[]>([]);

  // Edit modal
  const [editingExercise, setEditingExercise] = useState<PlannedExercise | null>(null);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [tempSets, setTempSets] = useState(3);
  const [tempReps, setTempReps] = useState(12);
  const [tempWeight, setTempWeight] = useState(0);
  const [tempNotes, setTempNotes] = useState('');
  const [tempUseTime, setTempUseTime] = useState(false);
  const [tempTimeStr, setTempTimeStr] = useState('00:30');

  const weekGridRef = useRef<HTMLDivElement | null>(null);
  const todayCardRef = useRef<HTMLDivElement | null>(null);

  // Dates are resolved on the client so the server and client markup agree.
  useEffect(() => {
    setCurrentWeekStart(new Date());
    setPlan(loadJSON<PlanMap>(PLANS_KEY, {}));
    setTemplates(loadJSON<ProgramTemplate[]>(TEMPLATES_KEY, SEED_TEMPLATES));
  }, []);

  useEffect(() => {
    if (currentWeekStart) setWeekDates(getWeekDates(currentWeekStart));
  }, [currentWeekStart]);

  // Scroll today's column into view when the week or patient changes.
  useEffect(() => {
    const grid = weekGridRef.current;
    if (!grid) return;
    const today = todayCardRef.current;
    grid.scrollLeft = today ? Math.max(0, today.offsetLeft - grid.offsetLeft) : 0;
  }, [weekDates, selectedPatient]);

  useEffect(() => {
    if (!saveStatus) return;
    const t = setTimeout(() => setSaveStatus(null), 2200);
    return () => clearTimeout(t);
  }, [saveStatus]);

  const persist = (next: PlanMap, message = 'Saved successfully') => {
    setPlan(next);
    saveJSON(PLANS_KEY, next);
    setSaveStatus({ kind: 'saved', text: message });
  };

  // A doctor plans across every clinic they cover; a physio only sees their own
  // caseload — the portal scoped the trainer planner the same way.
  const filteredPatients = useMemo(() => {
    const q = patientSearch.trim().toLowerCase();
    return PLANNER_PATIENTS.filter(
      (p) =>
        p.clinicId === selectedClinic &&
        (role === 'doctor' || p.physio === CURRENT_PHYSIO) &&
        (!q || p.name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
    );
  }, [patientSearch, selectedClinic, role]);

  const filteredExercises = useMemo(() => {
    const q = searchTerm.toLowerCase();
    return EXERCISE_LIBRARY.filter(
      (ex) =>
        ex.name.toLowerCase().includes(q) &&
        (selectedMuscle === 'all' || ex.muscleKey === selectedMuscle)
    );
  }, [searchTerm, selectedMuscle]);

  const getExercisesForDate = (date: string): PlannedExercise[] =>
    (selectedPatient && plan[planKey(selectedPatient.id, date)]) || [];

  const totalForWeek = weekDates.reduce((sum, d) => sum + getExercisesForDate(d.date).length, 0);

  /* ---------- drag & drop ---------- */

  const handleDragStart = (e: React.DragEvent, exercise: LibraryExercise) => {
    setDraggedExercise(exercise);
    setDraggedTemplate(null);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleTemplateDragStart = (e: React.DragEvent, template: ProgramTemplate) => {
    setDraggedTemplate(template);
    setDraggedExercise(null);
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDrop = (e: React.DragEvent, date: string) => {
    e.preventDefault();
    if (!selectedPatient) return;

    const key = planKey(selectedPatient.id, date);
    const existing = plan[key] || [];
    const existingIds = existing.map((ex) => ex.id);
    const stamp = Date.now();

    // Dropping a whole template: skip exercises already scheduled that day.
    if (draggedTemplate) {
      const fresh = draggedTemplate.exercises.filter((ex) => !existingIds.includes(ex.id));
      if (fresh.length === 0) {
        setSaveStatus({ kind: 'error', text: 'All exercises from this template are already on this day' });
        setDraggedTemplate(null);
        return;
      }
      const skipped = draggedTemplate.exercises.length - fresh.length;
      const added: PlannedExercise[] = fresh.map((ex, i) => ({
        ...ex,
        instanceId: `i_${stamp}_${i}`,
        sets: 3,
        reps: 12,
        weight: 0,
        notes: '',
        useTime: false,
        timeLimit: 30,
      }));
      persist(
        { ...plan, [key]: [...existing, ...added] },
        skipped ? `Added ${added.length} exercises (${skipped} already there)` : `Added ${added.length} exercises`
      );
      setDraggedTemplate(null);
      return;
    }

    if (!draggedExercise) return;
    if (existingIds.includes(draggedExercise.id)) {
      setSaveStatus({ kind: 'error', text: 'That exercise is already on this day' });
      setDraggedExercise(null);
      return;
    }

    const added: PlannedExercise = {
      ...draggedExercise,
      instanceId: `i_${stamp}`,
      sets: 3,
      reps: 12,
      weight: 0,
      notes: '',
      useTime: false,
      timeLimit: 30,
    };
    persist({ ...plan, [key]: [...existing, added] });
    setDraggedExercise(null);
  };

  const removeExercise = (date: string, instanceId: string) => {
    if (!selectedPatient) return;
    const key = planKey(selectedPatient.id, date);
    persist(
      { ...plan, [key]: (plan[key] || []).filter((ex) => ex.instanceId !== instanceId) },
      'Exercise removed'
    );
  };

  /* ---------- edit modal ---------- */

  const openEditModal = (date: string, exercise: PlannedExercise) => {
    setEditDate(date);
    setEditingExercise(exercise);
    setTempSets(exercise.sets || 3);
    setTempReps(exercise.reps || 12);
    setTempWeight(exercise.weight || 0);
    setTempNotes(exercise.notes || '');
    setTempUseTime(!!exercise.useTime);
    setTempTimeStr(formatMMSS(exercise.timeLimit || 30));
  };

  const closeEditModal = () => {
    setEditingExercise(null);
    setEditDate(null);
  };

  const saveExerciseChanges = () => {
    if (!selectedPatient || !editingExercise || !editDate) return;
    const key = planKey(selectedPatient.id, editDate);
    const next = (plan[key] || []).map((ex) =>
      ex.instanceId === editingExercise.instanceId
        ? {
            ...ex,
            sets: tempSets,
            reps: tempReps,
            weight: tempWeight,
            notes: tempNotes,
            useTime: tempUseTime,
            timeLimit: parseTimeToSeconds(tempTimeStr),
          }
        : ex
    );
    persist({ ...plan, [key]: next });
    closeEditModal();
  };

  /* ---------- week nav ---------- */

  const navigateWeek = (direction: number) => {
    setCurrentWeekStart((prev) => {
      const d = new Date(prev || new Date());
      d.setDate(d.getDate() + direction * 7);
      return d;
    });
  };

  const goToCurrentWeek = () => setCurrentWeekStart(new Date());

  const weekRangeDisplay = () => {
    if (weekDates.length === 0) return '';
    const first = weekDates[0].date;
    const last = weekDates[6].date;
    return `${formatDisplayDate(first)} - ${formatDisplayDate(last)}`;
  };

  const categoryStyles: Record<string, string> = {
    beginner: 'bg-green-50 border-green-300 hover:border-green-400',
    intermediate: 'bg-blue-50 border-blue-300 hover:border-blue-400',
    advanced: 'bg-purple-50 border-purple-300 hover:border-purple-400',
  };
  const categoryTextColors: Record<string, string> = {
    beginner: 'text-green-700',
    intermediate: 'text-blue-700',
    advanced: 'text-purple-700',
  };

  return (
    <div className="w-full">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-sr-ink mb-2">Program Schedule Planner</h1>
        <p className="text-sr-body text-sm sm:text-base">
          {selectedPatient ? (
            <>
              Creating program for <span className="font-semibold">{selectedPatient.name}</span> ({selectedPatient.email})
            </>
          ) : (
            'Select a patient to create their program'
          )}
        </p>
      </div>

      {saveStatus && (
        <div
          className={`fixed top-6 right-6 px-4 py-3 rounded-lg shadow-lg z-50 text-white ${
            saveStatus.kind === 'saved' ? 'bg-sr-primary' : 'bg-red-500'
          }`}
        >
          {saveStatus.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Patients sidebar */}
        <div className="lg:col-span-2 bg-white rounded-lg shadow-sm p-3 h-fit lg:sticky lg:top-6">
          <h2 className="text-base font-semibold mb-3 text-sr-ink flex items-center gap-2">
            <Users size={16} className="text-sr-primary" />
            Patients ({filteredPatients.length})
          </h2>

          <div className="mb-3 space-y-2">
            <select
              value={selectedClinic}
              onChange={(e) => setSelectedClinic(e.target.value)}
              className="w-full text-black px-2 py-1.5 text-xs border border-sr-control rounded-lg"
            >
              {PLANNER_CLINICS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <div className="relative">
              <span className="absolute left-2 top-2 text-gray-400">
                <Search size={12} />
              </span>
              <input
                type="text"
                placeholder="Search..."
                value={patientSearch}
                onChange={(e) => setPatientSearch(e.target.value)}
                className="w-full text-black pl-6 pr-2 py-1.5 text-xs border border-sr-control rounded-lg"
              />
            </div>
          </div>

          <div className="space-y-1.5 max-h-[calc(100vh-320px)] overflow-y-auto">
            {filteredPatients.length === 0 ? (
              <div className="text-center py-4 text-sr-muted text-xs">No patients found</div>
            ) : (
              filteredPatients.map((p) => {
                const isSelected = selectedPatient?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => setSelectedPatient(p)}
                    className={`p-2 rounded-lg cursor-pointer transition-all ${
                      isSelected
                        ? 'bg-sr-primary text-white shadow-md'
                        : 'bg-sr-shelf hover:bg-sr-primary-soft border border-sr-line hover:border-sr-primary/30'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
                          isSelected ? 'bg-sr-primary' : 'bg-sr-primary-soft'
                        }`}
                      >
                        <span className={`font-bold text-xs ${isSelected ? 'text-white' : 'text-sr-primary-hover'}`}>
                          {p.name.charAt(0)}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className={`font-medium text-xs truncate ${isSelected ? 'text-white' : 'text-sr-ink'}`}>
                          {p.name}
                        </div>
                        <div className={`text-xs truncate ${isSelected ? 'text-white/80' : 'text-sr-muted'}`}>
                          {p.level}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {!selectedPatient ? (
          <div className="lg:col-span-10 bg-white rounded-xl border-2 border-dashed border-sr-control p-12 text-center flex flex-col items-center justify-center min-h-[400px]">
            <span className="text-gray-400 mb-4">
              <Calendar size={64} />
            </span>
            <h3 className="text-xl font-semibold text-sr-ink mb-2">Select a Patient</h3>
            <p className="text-sr-body">Click a patient from the list to build their program</p>
          </div>
        ) : (
          <>
            {/* Exercise library / templates sidebar */}
            <div className="lg:col-span-2 bg-white rounded-lg shadow-sm p-3 h-fit lg:sticky lg:top-6">
              <div className="flex items-center bg-sr-page rounded-lg p-1 mb-3">
                <button
                  onClick={() => setSidebarTab('exercises')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    sidebarTab === 'exercises' ? 'bg-white text-sr-ink shadow-sm' : 'text-sr-muted hover:text-gray-700'
                  }`}
                >
                  <Search size={14} /> Exercises
                </button>
                <button
                  onClick={() => setSidebarTab('templates')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    sidebarTab === 'templates' ? 'bg-white text-sr-ink shadow-sm' : 'text-sr-muted hover:text-gray-700'
                  }`}
                >
                  <List size={14} /> Templates
                  {templates.length > 0 && (
                    <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-sr-primary-soft text-sr-primary-hover text-[10px] font-bold">
                      {templates.length}
                    </span>
                  )}
                </button>
              </div>

              {sidebarTab === 'exercises' ? (
                <>
                  <div className="mb-4 relative">
                    <span className="absolute left-3 top-3 text-gray-400">
                      <Search size={16} />
                    </span>
                    <input
                      type="text"
                      placeholder="Search exercises..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full text-black pl-10 pr-4 py-2 border border-sr-control rounded-lg"
                    />
                  </div>

                  <div className="mb-4">
                    <select
                      value={selectedMuscle}
                      onChange={(e) => setSelectedMuscle(e.target.value)}
                      className="w-full text-black px-3 py-2 border border-sr-control rounded-lg"
                    >
                      <option value="all">All Body Regions</option>
                      {MUSCLE_GROUPS.map((m) => (
                        <option key={m.key} value={m.key}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {filteredExercises.map((exercise) => (
                      <div
                        key={exercise.id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, exercise)}
                        className="bg-sr-shelf rounded-lg border border-sr-line cursor-move hover:bg-sr-shelf hover:border-gray-300 transition-colors overflow-hidden"
                      >
                        <ExerciseThumb
                          name={exercise.name}
                          image={exercise.image}
                          className="w-full h-24"
                          rounded="rounded-none"
                        />
                        <div className="flex items-center gap-2 px-2 py-2.5 border-t border-sr-line">
                          <span className="text-gray-300 flex-shrink-0">
                            <GripVertical size={16} />
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="font-medium text-sm text-sr-ink truncate">{exercise.name}</div>
                            <div className="text-xs text-sr-muted">{exercise.muscle}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                    {filteredExercises.length === 0 && (
                      <p className="text-xs text-gray-400 text-center py-6">No exercises match your filters.</p>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-sr-muted mb-3">
                    Drag a template onto a day to assign it to {selectedPatient.name}.
                  </p>
                  {templates.length === 0 ? (
                    <div className="text-center py-6 bg-sr-shelf rounded-lg border border-dashed border-sr-control">
                      <p className="text-xs text-sr-muted font-medium">No saved templates</p>
                      <p className="text-xs text-gray-400 mt-1">Create in Program Templates</p>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-[32rem] overflow-y-auto">
                      {templates.map((t) => (
                        <div
                          key={t.id}
                          draggable
                          onDragStart={(e) => handleTemplateDragStart(e, t)}
                          className={`border-2 rounded-lg p-2.5 cursor-move transition-all ${
                            categoryStyles[t.category] || 'bg-sr-shelf border-sr-control'
                          }`}
                          title={`${t.category.toUpperCase()} - ${t.exercises.length} exercises`}
                        >
                          <div className="flex items-start gap-2">
                            <span className="text-gray-400 flex-shrink-0 mt-0.5">
                              <GripVertical size={16} />
                            </span>
                            <div className="flex-1 min-w-0">
                              <span className={`text-xs font-bold uppercase ${categoryTextColors[t.category]}`}>
                                {t.category}
                              </span>
                              <h4 className="font-semibold text-sr-ink text-sm truncate">{t.name}</h4>
                              <p className="text-xs text-sr-muted">{t.exercises.length} exercises</p>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Calendar */}
            <div className="lg:col-span-8">
              <div className="bg-white rounded-lg shadow-sm p-3 sm:p-4 mb-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-sr-primary">
                      <Calendar size={20} />
                    </span>
                    <h2 className="text-base sm:text-lg font-semibold text-sr-ink">Weekly Calendar</h2>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-4">
                    <div className="flex items-center gap-1 sm:gap-2">
                      <button onClick={() => navigateWeek(-1)} className="p-2 rounded-lg hover:bg-sr-shelf text-sr-body">
                        <ChevronLeft size={18} />
                      </button>
                      <span className="font-semibold text-sr-ink text-xs sm:text-base min-w-[140px] sm:min-w-[200px] text-center">
                        {weekRangeDisplay()}
                      </span>
                      <button onClick={() => navigateWeek(1)} className="p-2 rounded-lg hover:bg-sr-shelf text-sr-body">
                        <ChevronRight size={18} />
                      </button>
                    </div>

                    <button
                      onClick={goToCurrentWeek}
                      className="px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm bg-sr-primary-soft text-sr-primary-hover rounded-lg hover:bg-sr-primary-soft font-medium transition-colors"
                    >
                      Today
                    </button>
                  </div>

                  <div className="text-xs sm:text-sm text-sr-body">Total: {totalForWeek} exercises</div>
                </div>
              </div>

              <div ref={weekGridRef} className="flex gap-3 overflow-x-auto pb-4 scroll-smooth">
                {weekDates.map((day) => {
                  const dayExercises = getExercisesForDate(day.date);
                  return (
                    <div
                      key={day.date}
                      ref={day.isToday ? todayCardRef : null}
                      className="bg-white rounded-lg shadow-sm border-2 border-sr-line overflow-hidden hover:border-sr-primary/40 transition-colors flex-shrink-0 w-64 sm:w-80"
                    >
                      <div className={`p-3 text-center ${day.isToday ? 'bg-sr-primary text-white' : 'bg-sr-shelf text-sr-ink'}`}>
                        <div className="font-bold text-sm">{day.dayShort.toUpperCase()}</div>
                        <div className={`text-xs ${day.isToday ? 'text-white/80' : 'text-sr-muted'}`}>
                          {formatDisplayDate(day.date)}
                        </div>
                        <div className="text-xs mt-1">{dayExercises.length} exercises</div>
                      </div>

                      <div
                        onDragOver={handleDragOver}
                        onDrop={(e) => handleDrop(e, day.date)}
                        className="p-2 min-h-[300px] bg-sr-shelf border-2 border-dashed border-sr-control m-2 rounded-lg transition-all hover:border-sr-primary/50 hover:bg-sr-primary-soft"
                      >
                        {dayExercises.length === 0 ? (
                          <div className="flex flex-col items-center justify-center h-full py-8 text-gray-400">
                            <Plus size={32} />
                            <span className="text-xs text-center mt-2">Drop exercises here</span>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {dayExercises.map((exercise) => (
                              <div
                                key={exercise.instanceId}
                                className="rounded-lg shadow-sm text-xs bg-white border border-sr-line overflow-hidden"
                              >
                                <div className="p-2.5">
                                  <div className="flex items-center gap-2">
                                    <ExerciseThumb name={exercise.name} image={exercise.image} />
                                    <div className="flex-1 min-w-0">
                                      <div className="font-semibold text-sr-ink truncate text-sm mb-0.5">
                                        {exercise.name}
                                      </div>
                                      <div className="text-xs font-medium text-sr-primary">
                                        {exercise.sets}x
                                        {exercise.useTime ? formatMMSS(exercise.timeLimit) : exercise.reps} @{' '}
                                        {exercise.weight}kg
                                      </div>
                                    </div>
                                    <div className="flex gap-1 flex-shrink-0">
                                      <button
                                        onClick={() => openEditModal(day.date, exercise)}
                                        className="bg-blue-50 rounded p-1.5 hover:bg-blue-100 text-blue-600"
                                        title="Edit program details"
                                      >
                                        <Edit2 size={14} />
                                      </button>
                                      <button
                                        onClick={() => removeExercise(day.date, exercise.instanceId)}
                                        className="bg-red-50 rounded p-1.5 hover:bg-red-100 text-red-600"
                                        title="Remove exercise"
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </div>
                                  </div>
                                  {exercise.notes && (
                                    <p className="mt-1.5 text-[11px] text-sr-muted line-clamp-2">{exercise.notes}</p>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Edit exercise modal */}
      {editingExercise && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md shadow-2xl">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold text-sr-ink">Edit Exercise</h3>
              <button onClick={closeEditModal} className="text-gray-400 hover:text-gray-600">
                <X size={24} />
              </button>
            </div>

            <div className="flex items-center gap-3 mb-6 p-3 bg-sr-shelf rounded-lg">
              <ExerciseThumb name={editingExercise.name} image={editingExercise.image} className="w-16 h-16" />
              <div className="flex-1 min-w-0">
                <div className="font-bold text-sr-ink truncate">{editingExercise.name}</div>
                <div className="text-sm text-sr-muted">{editingExercise.muscle}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 mb-6">
              <div>
                <label className="block text-sm font-medium text-sr-body mb-2">Sets</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={tempSets}
                  onChange={(e) => setTempSets(parseInt(e.target.value) || 1)}
                  className="w-full px-3 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-sm font-medium text-sr-body">{tempUseTime ? 'Time' : 'Reps'}</label>
                  {/* off = counted reps, on = timed hold */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tempUseTime}
                    aria-label="Use a time limit instead of reps"
                    onClick={() => setTempUseTime((v) => !v)}
                    className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${
                      tempUseTime ? 'bg-sr-primary' : 'bg-gray-300'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        tempUseTime ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </button>
                </div>
                {tempUseTime ? (
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="mm:ss"
                    value={tempTimeStr}
                    onChange={(e) => setTempTimeStr(maskMMSS(e.target.value))}
                    onBlur={() => setTempTimeStr(formatMMSS(parseTimeToSeconds(tempTimeStr)))}
                    className="w-full px-2 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg"
                  />
                ) : (
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={tempReps}
                    onChange={(e) => setTempReps(parseInt(e.target.value) || 1)}
                    className="w-full px-3 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg"
                  />
                )}
              </div>
              <div>
                <label className="block text-sm font-medium text-sr-body mb-2">Weight (kg)</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={tempWeight}
                  onChange={(e) => setTempWeight(parseFloat(e.target.value) || 0)}
                  className="w-full px-3 py-2.5 text-center text-lg text-black font-semibold border-2 border-sr-control rounded-lg"
                />
              </div>
            </div>

            <div className="mb-6">
              <label className="block text-sm font-medium text-sr-body mb-2">Notes (optional)</label>
              <textarea
                value={tempNotes}
                onChange={(e) => setTempNotes(e.target.value)}
                placeholder="Add instructions or precautions..."
                rows={4}
                className="w-full px-3 py-2.5 text-black border-2 border-sr-control rounded-lg resize-none"
              />
            </div>

            <div className="flex gap-3">
              <button
                onClick={closeEditModal}
                className="flex-1 px-4 py-3 border-2 border-sr-control text-sr-body rounded-lg font-semibold hover:bg-sr-shelf"
              >
                Cancel
              </button>
              <button
                onClick={saveExerciseChanges}
                className="flex-1 px-4 py-3 bg-sr-primary text-white rounded-lg font-semibold hover:bg-sr-primary-hover flex items-center justify-center gap-2"
              >
                <Save size={18} />
                Save Changes
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
