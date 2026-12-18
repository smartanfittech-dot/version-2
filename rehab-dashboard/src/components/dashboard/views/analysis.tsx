/**
 * Analysis views: session analysis, adherence, outcomes.
 */

'use client';

import React from 'react';
import type { Role } from '@/config/rbac';
import { PlayCircle, CheckCircle, TrendingUp, Target, Clock } from '@/components/icons';
import { StatCard } from '../widgets';
import { Column, DataTable, PageHeader, StatusPill, GREEN, INK, MUTED } from '../ui';
import type { AdherenceRow, SessionRow } from '@/types/dashboard';

export function SessionsView({ role, sessions }: { role: Role; sessions: SessionRow[] }) {
  const columns: Column<SessionRow>[] = [
    { key: 'patient', label: 'Patient', render: (r) => <span style={{ color: INK, fontWeight: 500 }}>{r.patient}</span> },
    { key: 'program', label: 'Program' },
    { key: 'date', label: 'When' },
    { key: 'duration', label: 'Duration', align: 'right' },
    {
      key: 'formScore',
      label: 'Form score',
      align: 'right',
      render: (r) =>
        r.formScore ? (
          <span style={{ fontWeight: 600, color: r.formScore >= 80 ? GREEN : '#c9821b' }}>{r.formScore}</span>
        ) : (
          <span style={{ color: MUTED }}>—</span>
        ),
    },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
  ];

  const completed = sessions.filter((s) => s.status === 'Completed');
  const avgForm = completed.length
    ? Math.round(completed.reduce((a, s) => a + s.formScore, 0) / completed.length)
    : 0;

  return (
    <>
      <PageHeader
        title="Session Analysis"
        description={
          role === 'doctor'
            ? 'Movement quality across every session logged in your clinics.'
            : 'Movement quality across the sessions your patients have logged.'
        }
      />
      <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: '1rem', marginBottom: '1.5rem' }}>
        <StatCard icon={PlayCircle} title="Sessions logged" value={sessions.length} subtitle="This week" />
        <StatCard icon={Target} title="Average form score" value={avgForm} subtitle="Completed sessions" />
        <StatCard
          icon={Clock}
          title="Missed"
          value={sessions.filter((s) => s.status === 'Missed').length}
          subtitle="Needs follow-up"
        />
      </div>
      <DataTable
        title="Recent sessions"
        icon={PlayCircle}
        columns={columns}
        rows={sessions}
        searchPlaceholder="Search sessions..."
        emptyMessage="No sessions logged yet."
      />
    </>
  );
}

export function AdherenceView({ role, adherence }: { role: Role; adherence: AdherenceRow[] }) {
  const columns: Column<AdherenceRow>[] = [
    { key: 'patient', label: 'Patient', render: (r) => <span style={{ color: INK, fontWeight: 500 }}>{r.patient}</span> },
    { key: 'assigned', label: 'Assigned', align: 'right' },
    { key: 'completed', label: 'Completed', align: 'right' },
    { key: 'missed', label: 'Missed', align: 'right' },
    { key: 'streak', label: 'Streak', align: 'right', render: (r) => `${r.streak} days` },
    {
      key: 'assigned',
      label: 'Rate',
      align: 'right',
      render: (r) => {
        const rate = Math.round((r.completed / r.assigned) * 100);
        return <span style={{ fontWeight: 600, color: rate >= 75 ? GREEN : '#c9821b' }}>{rate}%</span>;
      },
    },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
  ];

  const totals = adherence.reduce(
    (a, r) => ({ assigned: a.assigned + r.assigned, completed: a.completed + r.completed, missed: a.missed + r.missed }),
    { assigned: 0, completed: 0, missed: 0 }
  );
  const overall = totals.assigned ? Math.round((totals.completed / totals.assigned) * 100) : 0;

  return (
    <>
      <PageHeader
        title={role === 'doctor' ? 'Adherence' : 'Adherence Tracking'}
        description="How reliably patients are completing the sessions assigned to them."
      />
      <div className="grid grid-cols-1 sm:grid-cols-3" style={{ gap: '1rem', marginBottom: '1.5rem' }}>
        <StatCard icon={TrendingUp} title="Overall adherence" value={`${overall}%`} subtitle="All patients" />
        <StatCard icon={CheckCircle} title="Sessions completed" value={totals.completed} subtitle={`of ${totals.assigned} assigned`} />
        <StatCard
          icon={Clock}
          title="At risk"
          value={adherence.filter((r) => r.status === 'At risk').length}
          subtitle="Below 70% adherence"
        />
      </div>
      <DataTable
        title="Per-patient adherence"
        icon={CheckCircle}
        columns={columns}
        rows={adherence}
        searchPlaceholder="Search patients..."
        emptyMessage="No adherence data yet."
      />
    </>
  );
}
