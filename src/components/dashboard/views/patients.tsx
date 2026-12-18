/**
 * Patients — the doctor's roster and a physio's caseload.
 *
 * Patients are /users records created by the patient app. Someone joins a
 * physiotherapist with that physiotherapist's practice code; the doctor's
 * screen here is read-only except for assigning an approved patient to a
 * physiotherapist.
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Role } from '@/config/rbac';
import { Users } from '@/components/icons';
import { Avatar, Column, DataTable, PageHeader } from '../ui';
import type { RegistryPatient } from '@/lib/patients/registry';
import type { Physio } from '@/types/dashboard';

export interface PatientActionState {
  ok: boolean;
  message: string;
}

export function PatientsView({
  role,
  patients,
  physios = [],
  manage,
}: {
  role: Role;
  /** Approved patients: the doctor's roster, or a physio's caseload. */
  patients: RegistryPatient[];
  physios?: Physio[];
  /** Absent for physiotherapists, who cannot reassign. */
  manage?: {
    assign: (patientUid: string, physioUid: string | null) => Promise<PatientActionState>;
  };
}) {
  const isDoctor = role === 'doctor';
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const [conditionFilter, setConditionFilter] = useState('');

  const conditions = useMemo(
    () => Array.from(new Set(patients.map((p) => p.condition).filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [patients]
  );

  const visiblePatients = useMemo(() => {
    const byCondition = conditionFilter
      ? patients.filter((p) => p.condition === conditionFilter)
      : patients;
    return [...byCondition].sort((a, b) => a.name.localeCompare(b.name));
  }, [patients, conditionFilter]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = (id: string, op: () => Promise<PatientActionState>) => {
    setBusyId(id);
    op()
      .then((result) => setToast(result.message))
      .catch(() => setToast('Something went wrong. Please try again.'))
      .finally(() => setBusyId(null));
  };

  const physioName = (uid: string | null) =>
    physios.find((p) => p.id === uid)?.name ?? 'Unassigned';

  const columns: Column<RegistryPatient>[] = [
    {
      key: 'name',
      label: 'Patient',
      render: (r) => (
        <span className="flex items-center gap-3">
          <Avatar name={r.name} />
          <span className="min-w-0">
            <span className="block truncate font-semibold text-sr-ink">{r.name}</span>
            <span className="block truncate text-xs text-sr-muted">{r.email || 'No email'}</span>
          </span>
        </span>
      ),
    },
    {
      key: 'condition',
      label: 'Condition',
      render: (r) => <span className="text-sr-ink">{r.condition}</span>,
    },
    ...(isDoctor && manage
      ? [
          {
            key: 'physioUid',
            label: 'Physiotherapist',
            render: (r: RegistryPatient) => (
              <select
                value={r.physioUid ?? ''}
                disabled={busyId === r.uid}
                onChange={(e) => run(r.uid, () => manage.assign(r.uid, e.target.value || null))}
                className="rounded-lg border border-sr-control bg-white px-2.5 py-1.5 text-sm text-sr-ink disabled:opacity-50"
              >
                <option value="">Unassigned</option>
                {physios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ),
          } as Column<RegistryPatient>,
        ]
      : [
          {
            key: 'physioUid',
            label: 'Physiotherapist',
            render: (r: RegistryPatient) => physioName(r.physioUid),
          } as Column<RegistryPatient>,
        ]),
    {
      key: 'heightCm',
      label: 'Height / weight',
      render: (r) => (
        <span className="text-[13px] text-sr-muted">
          {r.heightCm ? `${r.heightCm} cm` : '—'} · {r.weightKg ? `${r.weightKg} kg` : '—'}
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Patients"
        description={`${patients.length} active${isDoctor ? ' · assign each one a physiotherapist' : ''}`}
      />

      <DataTable
        title={isDoctor ? 'All patients' : 'My caseload'}
        icon={Users}
        columns={columns}
        rows={visiblePatients}
        // A physio opens a patient's page; the doctor's row holds the assign control instead.
        onRowClick={isDoctor ? undefined : (r) => router.push(`/dashboard/physio/patients/${encodeURIComponent(r.uid)}`)}
        searchPlaceholder="Search by name or email"
        filters={
          conditions.length > 0 ? (
            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              aria-label="Filter by condition"
              className="rounded-lg border border-sr-control bg-white px-2.5 py-2 text-[13px] text-sr-ink outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20"
            >
              <option value="">All conditions</option>
              {conditions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : undefined
        }
        emptyMessage={
          isDoctor
            ? 'No patients yet. They join a physiotherapist with that physiotherapist\'s practice code.'
            : 'No patients assigned to you yet.'
        }
      />

      {toast && (
        <div className="fixed right-6 top-6 z-50 rounded-lg bg-sr-dark px-4 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}
