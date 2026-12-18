/**
 * Reps Overview and Rep Analysis
 *
 * Port of the portal's session analysis cards. Reps Overview sits under the
 * exercise selector; Rep Analysis closes the sidebar with per-rep form and the
 * left/right comparison.
 *
 * Symmetry is measured range of motion, not an estimate — it appears once the
 * avatar has posed the clip. The portal draws it over a body illustration; that
 * asset isn't in this project, so the same numbers are laid out as paired rows.
 */

'use client';

import React from 'react';
import type { RepDetail, RepQuality } from '@/lib/anim/reps';
import type { AngleSeries, JointKey } from '@/lib/anim/kinematics';

const FORM_BANDS = [
  { min: 7, label: 'Ready', pill: 'bg-green-100 text-green-700', num: 'text-green-600' },
  { min: 5, label: 'Monitor', pill: 'bg-amber-100 text-amber-700', num: 'text-amber-600' },
  { min: -1, label: 'At Risk', pill: 'bg-red-100 text-red-700', num: 'text-red-600' },
];

const QUALITY_STYLES: Record<RepQuality, { label: string; text: string; bg: string; bar: string }> = {
  good: { label: 'Good', text: 'text-sr-primary-hover', bg: 'bg-sr-primary-soft', bar: 'bg-sr-primary' },
  moderate: { label: 'Moderate', text: 'text-amber-700', bg: 'bg-amber-100', bar: 'bg-amber-500' },
  poor: { label: 'Poor', text: 'text-red-700', bg: 'bg-red-100', bar: 'bg-red-500' },
};

export function RepsOverviewPanel({
  totalReps,
  goodReps,
  poorReps,
  analysed,
}: {
  totalReps: number;
  goodReps: number;
  poorReps: number;
  /**
   * Whether posture rows were actually scored. Counting only good/poor would
   * read as "no analysis" for a set that came back entirely moderate.
   */
  analysed: boolean;
}) {
  const score = analysed && totalReps > 0 ? Math.round((goodReps / totalReps) * 100) / 10 : null;
  const band = score != null ? FORM_BANDS.find((b) => score >= b.min)! : null;

  return (
    <div className="bg-white rounded-lg p-4 border border-sr-line">
      <h3 className="text-xs font-bold text-sr-body mb-3 tracking-wider">REPS OVERVIEW</h3>
      <div className="flex justify-around">
        {[
          { value: totalReps, label: 'Total Reps', color: 'text-blue-600' },
          { value: goodReps, label: 'Good Reps', color: 'text-green-600' },
          { value: poorReps, label: 'Poor Reps', color: 'text-red-600' },
        ].map((cell) => (
          <div key={cell.label} className="text-center">
            <div className={`text-3xl font-bold mb-1 ${cell.color}`}>{cell.value}</div>
            <div className="text-xs text-sr-muted">{cell.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-4 pt-3 border-t border-sr-line">
        {score == null || !band ? (
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-sr-muted">Form Score</span>
            <span className="text-[10px] text-gray-400">Awaiting posture analysis</span>
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold text-sr-muted">Form Score</p>
              <p className={`text-2xl font-bold ${band.num}`}>
                {score}
                <span className="text-sm font-medium text-gray-400">/10</span>
              </p>
              <p className="text-[10px] text-gray-400 mt-0.5">
                {goodReps} of {totalReps} reps clean
              </p>
            </div>
            <span className={`px-2.5 py-1 text-xs font-semibold rounded-full ${band.pill}`}>{band.label}</span>
          </div>
        )}
      </div>
    </div>
  );
}

const SYMMETRY_JOINTS: { label: string; left: JointKey; right: JointKey }[] = [
  { label: 'Shoulder', left: 'shoulderL', right: 'shoulderR' },
  { label: 'Hip', left: 'hipL', right: 'hipR' },
  { label: 'Knee', left: 'kneeL', right: 'kneeR' },
  { label: 'Ankle', left: 'ankleL', right: 'ankleR' },
];

const romOf = (series: number[] | undefined) => {
  const clean = (series ?? []).filter((v) => Number.isFinite(v));
  return clean.length < 2 ? 0 : Math.round(Math.max(...clean) - Math.min(...clean));
};

function SymmetrySection({ angles }: { angles: AngleSeries }) {
  const rows = SYMMETRY_JOINTS.map((j) => ({
    label: j.label,
    left: romOf(angles[j.left]),
    right: romOf(angles[j.right]),
  }));
  const max = Math.max(60, ...rows.flatMap((r) => [r.left, r.right]));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-[10px] font-bold tracking-wider">
        <span className="text-green-600">LEFT</span>
        <span className="text-orange-600">RIGHT</span>
      </div>
      {rows.map((r) => {
        const diff = Math.max(r.left, r.right) > 0 ? Math.abs(r.left - r.right) / Math.max(r.left, r.right) : 0;
        return (
          <div key={r.label} className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-9 shrink-0 text-right text-xs font-bold text-green-600">{r.left}°</span>
              <span className="flex-1 flex items-center gap-0.5">
                <span className="flex-1 h-2 bg-sr-page rounded-l-full overflow-hidden flex justify-end">
                  <span className="block h-full bg-green-500" style={{ width: `${(r.left / max) * 100}%` }} />
                </span>
                <span className="flex-1 h-2 bg-sr-page rounded-r-full overflow-hidden">
                  <span className="block h-full bg-orange-500" style={{ width: `${(r.right / max) * 100}%` }} />
                </span>
              </span>
              <span className="w-9 shrink-0 text-xs font-bold text-orange-600">{r.right}°</span>
            </div>
            <p className="text-center text-[10px] text-sr-muted">
              {r.label}
              {diff >= 0.15 && <span className="text-amber-600 font-semibold"> · {Math.round(diff * 100)}% apart</span>}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function RepFormDetails({ reps }: { reps: RepDetail[] }) {
  const scored = reps.filter((r) => r.hasData);
  const avg = scored.length ? Math.round(scored.reduce((sum, r) => sum + r.score, 0) / scored.length) : 0;
  const best = scored.reduce<RepDetail | null>((b, r) => (b == null || r.score > b.score ? r : b), null);
  const faults = [...new Set(reps.flatMap((r) => r.flags))];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs">
        <span className="text-sr-muted">
          Avg form <span className="font-semibold text-sr-body">{avg}</span>
          <span className="text-gray-400">/100</span>
        </span>
        {best && (
          <span className="text-sr-muted">
            Best: R{best.index} ({best.score})
          </span>
        )}
      </div>

      <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
        {reps.map((rep) => {
          const q = QUALITY_STYLES[rep.quality];
          return (
            <div key={rep.index} className="flex items-center gap-2">
              <span className="w-7 shrink-0 text-xs font-medium text-sr-body">R{rep.index}</span>
              <div className="flex-1 h-2.5 bg-sr-page rounded-full overflow-hidden">
                <div
                  className={`h-full ${q.bar} rounded-full transition-all duration-300`}
                  style={{ width: `${rep.hasData ? rep.score : 0}%` }}
                />
              </div>
              <span className="w-7 shrink-0 text-right text-xs font-bold text-sr-body">
                {rep.hasData ? rep.score : '—'}
              </span>
              <span className={`w-16 shrink-0 text-center text-[10px] px-1.5 py-0.5 rounded ${q.bg} ${q.text}`}>
                {q.label}
              </span>
            </div>
          );
        })}
      </div>

      {faults.length > 0 && (
        <div className="pt-1 border-t border-sr-line">
          <p className="text-[10px] text-gray-400 mb-1.5">Faults detected</p>
          <div className="flex flex-wrap gap-1">
            {faults.map((f) => (
              <span
                key={f}
                className="text-[10px] px-1.5 py-0.5 rounded-full border bg-red-50 border-red-200 text-red-600 font-medium"
              >
                {f}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function RepAnalysisPanel({
  repDetails,
  angles,
  isLoading = false,
}: {
  repDetails: RepDetail[];
  angles: AngleSeries | null;
  isLoading?: boolean;
}) {
  if (isLoading) {
    return (
      <div className="bg-white rounded-lg p-4 border border-sr-line">
        <div className="flex items-center justify-center py-8">
          <div className="text-center">
            <div className="w-8 h-8 border-4 border-sr-line border-t-blue-600 rounded-full animate-spin mx-auto mb-2" />
            <p className="text-xs text-sr-muted">Loading analysis…</p>
          </div>
        </div>
      </div>
    );
  }

  const hasRepForm = repDetails.some((r) => r.hasData);
  const hasSymmetry =
    !!angles && SYMMETRY_JOINTS.some((j) => romOf(angles[j.left]) > 0 || romOf(angles[j.right]) > 0);

  return (
    <div className="bg-white rounded-lg p-4 border border-sr-line space-y-4">
      <div>
        <h3 className="text-xs font-bold text-sr-body mb-2 tracking-wider">REP FORM</h3>
        {hasRepForm ? (
          <RepFormDetails reps={repDetails} />
        ) : (
          <p className="text-[10px] text-gray-400 leading-relaxed">
            No posture analysis shipped with this clip, so per-rep form can&apos;t be scored.
          </p>
        )}
      </div>

      <div className="border-t border-sr-line" />

      <div>
        <h3 className="text-xs font-bold text-sr-body mb-3 tracking-wider">SYMMETRY ANALYSIS</h3>
        {hasSymmetry && angles ? (
          <SymmetrySection angles={angles} />
        ) : (
          <p className="text-[10px] text-gray-400 leading-relaxed">
            Left/right range of motion appears once the clip has posed — it&apos;s measured live from the avatar
            joints, not estimated.
          </p>
        )}
      </div>
    </div>
  );
}
