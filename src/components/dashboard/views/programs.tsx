/**
 * Exercise library view.
 *
 * The planner and template screens live in ../ProgramPlanner.tsx and
 * ../ProgramTemplates.tsx — ports of the portal's WorkoutSchedule / Wishlist.
 */

'use client';

import React from 'react';
import type { Role } from '@/config/rbac';
import { Activity } from '@/components/icons';
import { Column, DataTable, PageHeader, PrimaryButton, StatusPill, INK } from '../ui';
import ExerciseThumb from '../ExerciseThumb';
import type { Exercise } from '@/types/dashboard';

export function ExercisesView({ role, exercises }: { role: Role; exercises: Exercise[] }) {
  const canEdit = role === 'doctor';

  const columns: Column<Exercise>[] = [
    {
      key: 'name',
      label: 'Exercise',
      render: (r) => (
        <span className="inline-flex items-center" style={{ gap: '0.75rem' }}>
          <ExerciseThumb name={r.name} image={r.image} className="w-14 h-11" rounded="rounded-lg" />
          <span style={{ color: INK, fontWeight: 500 }}>{r.name}</span>
        </span>
      ),
    },
    { key: 'bodyPart', label: 'Body part' },
    { key: 'difficulty', label: 'Difficulty' },
    { key: 'equipment', label: 'Equipment' },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
  ];

  return (
    <>
      <PageHeader
        title="Exercise Library"
        description="The movements available when building a rehabilitation program."
        action={canEdit ? <PrimaryButton>Add exercise</PrimaryButton> : undefined}
      />
      <DataTable
        title="All exercises"
        icon={Activity}
        columns={columns}
        rows={exercises}
        searchPlaceholder="Search exercises..."
        emptyMessage="The library is empty."
      />
    </>
  );
}
