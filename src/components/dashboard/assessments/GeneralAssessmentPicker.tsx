"use client";

/**
 * The exercise picker: the catalogue as one short row per exercise, A to Z,
 * narrowed by a search and by muscle and position chips; and beside it the
 * "To send" panel, where each picked exercise gets its reps or hold - or, for
 * a workout plan, the "In the plan" panel, with sets and a note as well.
 */

import { useState } from "react";
import { ExerciseRow, PickedExercise, type Picked } from "./ExercisePick";
import { POSITIONS, positionLabel } from "@/lib/rehab/positions";

export interface CatalogueExercise {
  exerciseId: string;
  name: string;
  muscle: string;
  position: string;
  image: string;
  condition: string;
}

const key = (s: string) => s.trim().toLowerCase();
const title = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : "");

/** Each muscle once, however it was capitalised, with how many exercises work it; most first. */
function muscleCounts(catalogue: CatalogueExercise[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const e of catalogue)
    if (key(e.muscle)) counts.set(key(e.muscle), (counts.get(key(e.muscle)) ?? 0) + 1);
  return [...counts.entries()].sort(([a, m], [b, n]) => n - m || a.localeCompare(b));
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
        on ? "border-sr-primary bg-sr-primary text-white" : "border-sr-line bg-white text-sr-body hover:border-sr-primary/50"
      }`}
    >
      {children}
    </button>
  );
}

/** The search box and the muscle and position chips. Enter adds the top match. */
function Filters({ catalogue, search, setSearch, muscle, setMuscle, position, setPosition, onEnter }: {
  catalogue: CatalogueExercise[];
  search: string;
  setSearch: (s: string) => void;
  muscle: string;
  setMuscle: (m: string) => void;
  position: string;
  setPosition: (p: string) => void;
  onEnter: () => void;
}) {
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          type="text"
          autoFocus
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && onEnter()}
          placeholder="Search… Enter adds the top one"
          className="min-w-0 flex-1 rounded-lg border border-sr-line px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
        />
        <div className="flex shrink-0 items-center gap-1.5" aria-label="Position">
          {POSITIONS.map((p) => (
            <Chip key={p} on={position === p} onClick={() => setPosition(position === p ? "" : p)}>
              {positionLabel(p)}
            </Chip>
          ))}
        </div>
      </div>
      {/* One row however many muscles there are; it scrolls sideways, and the fade says so. */}
      <div
        className="flex gap-1.5 overflow-x-auto pb-1 pr-6 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]"
        aria-label="Muscle"
      >
        <Chip on={!muscle} onClick={() => setMuscle("")}>All {catalogue.length}</Chip>
        {muscleCounts(catalogue).map(([m, n]) => (
          <Chip key={m} on={muscle === m} onClick={() => setMuscle(muscle === m ? "" : m)}>
            {title(m)} <span className="opacity-70">{n}</span>
          </Chip>
        ))}
      </div>
    </div>
  );
}

export default function GeneralAssessmentPicker({
  catalogue,
  picks,
  sentIds,
  plan = false,
  locked = new Set(),
  onToggle,
  onDose,
}: {
  catalogue: CatalogueExercise[];
  picks: Picked[];
  /** Exercises already on the patient's app today - in a plan, the ones sent on Day 0. */
  sentIds: Set<string>;
  plan?: boolean;
  /** In a plan, the exercises on the Program already: kept as prescribed. */
  locked?: Set<string>;
  onToggle: (exercise: CatalogueExercise) => void;
  onDose: (exerciseId: string, dose: Partial<Picked>) => void;
}) {
  const tag = (id: string) => (locked.has(id) ? "On the plan" : sentIds.has(id) ? (plan ? "Day 0" : "Sent") : null);
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("");
  const [position, setPosition] = useState("");
  const picked = new Set(picks.map((e) => e.exerciseId));

  const q = key(search);
  const shown = catalogue
    .filter(
      (e) =>
        (!muscle || key(e.muscle) === muscle) &&
        (!position || key(e.position) === position) &&
        (!q || key(e.name).includes(q) || key(e.muscle).includes(q) || key(e.exerciseId) === q),
    )
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  const addTop = () => {
    const top = shown.find((e) => !picked.has(e.exerciseId));
    if (top) onToggle(top);
    setSearch("");
  };
  /** Works before the catalogue has loaded: the picked row has what toggling needs. */
  const remove = (p: Picked) => onToggle(catalogue.find((e) => e.exerciseId === p.exerciseId) ?? { ...p, condition: "" });

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <Filters {...{ catalogue, search, setSearch, muscle, setMuscle, position, setPosition }} onEnter={addTop} />
        <div className="mt-2 h-[22rem] overflow-y-auto rounded-xl border border-sr-line p-1">
          {shown.map((ex) => (
            <ExerciseRow
              key={ex.exerciseId}
              exercise={ex}
              picked={picked.has(ex.exerciseId)}
              sent={tag(ex.exerciseId)}
              onToggle={() => onToggle(ex)}
            />
          ))}
          {!shown.length && (
            <p className="py-6 text-center text-sm text-sr-muted">
              {catalogue.length ? "No match." : "Loading exercises…"}
            </p>
          )}
        </div>
      </div>
      {/* The panel is as tall as the list beside it, and scrolls inside. */}
      <section className="relative">
        <div className="flex max-h-[24rem] flex-col rounded-xl bg-sr-shelf p-3 md:absolute md:inset-0 md:max-h-none">
          <h5 className="text-xs font-semibold uppercase tracking-wide text-sr-muted">
            {plan ? "In the plan" : "To send"} · {picks.length}
          </h5>
          {picks.length ? (
            <ul className="mt-2 min-h-0 flex-1 space-y-2 overflow-y-auto">
              {picks.map((p) => (
                <PickedExercise
                  key={p.exerciseId}
                  picked={p}
                  sent={tag(p.exerciseId)}
                  plan={plan}
                  locked={locked.has(p.exerciseId)}
                  onDose={(dose) => onDose(p.exerciseId, dose)}
                  onRemove={() => remove(p)}
                />
              ))}
            </ul>
          ) : (
            <p className="m-auto py-8 text-center text-sm text-sr-muted">
              Click an exercise to add it here.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
