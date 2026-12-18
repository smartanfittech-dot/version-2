/**
 * People views: clinics, physiotherapists, patients, referrals.
 *
 * `role` decides scope: a doctor sees every clinic's roster, a physio sees only
 * their own caseload — the same split the portal made between head_coach and
 * trainer.
 */

'use client';

import React, { useEffect, useState } from 'react';
import type { Role } from '@/config/rbac';
import { useRouter } from 'next/navigation';
import { Activity, Building, UserCog, Users, Search, Filter, LayoutGrid, List } from '@/components/icons';
import { StatCard } from '../widgets';
import {
  Avatar,
  BORDER,
  CardGrid,
  Column,
  DataTable,
  InfoCard,
  PageHeader,
  PrimaryButton,
  StatusPill,
  GREEN,
  INK,
  MUTED,
} from '../ui';
import ClinicDetailDrawer from '../ClinicDetailDrawer';
import { ACCESS_LABELS } from '@/shared/physioAccess';
import InvitePhysioModal from '../InvitePhysioModal';
import type { Clinic, Physio } from '@/types/dashboard';
import type { PhysioFormValues } from '../InvitePhysioModal';
import type { PhysioDraft } from '@/lib/physios/invite';
import type { PhysioActionState } from '@/app/dashboard/admin/physiotherapists/actions';
import { hasPermission } from '@/config/rbac';

/** A compact text button for the actions column. */
function RowAction({
  label,
  onClick,
  disabled,
  tone = 'default',
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`text-xs font-medium px-2 py-1 rounded hover:bg-sr-shelf disabled:opacity-40 ${
        tone === 'danger' ? 'text-red-600' : 'text-sr-body'
      }`}
    >
      {label}
    </button>
  );
}

const pct = (v: number) => (
  <span style={{ fontWeight: 600, color: v >= 75 ? GREEN : v > 0 ? '#c9821b' : MUTED }}>{v}%</span>
);

export function ClinicsView({ role, clinics }: { role: Role; clinics: Clinic[] }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const filtered = clinics.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery = !q || c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === 'all' ||
      (statusFilter === 'active' && c.status !== 'Inactive') ||
      (statusFilter === 'at-risk' && c.status === 'At risk');
    return matchesQuery && matchesStatus;
  });

  const selected = clinics.find((c) => c.id === selectedId) || null;
  const maxPatients = Math.max(...clinics.map((c) => c.patients), 1);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-sr-ink">My Clinics</h1>
          <p className="text-sr-muted mt-1">
            {clinics.length} clinic{clinics.length !== 1 ? 's' : ''} assigned to you · click one for details
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-sr-line p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <Search size={20} />
            </span>
            <input
              type="text"
              placeholder="Search clinics by name, city..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-sr-ink w-full pl-10 pr-4 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-400">
              <Filter size={20} />
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="text-sr-ink px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="at-risk">At risk</option>
            </select>
          </div>
          <div className="flex items-center border border-sr-line rounded-lg overflow-hidden">
            <button
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`p-2 ${viewMode === 'grid' ? 'bg-sr-primary-soft text-sr-primary' : 'text-gray-400 hover:text-gray-600'}`}
            >
              <LayoutGrid size={20} />
            </button>
            <button
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`p-2 ${viewMode === 'list' ? 'bg-sr-primary-soft text-sr-primary' : 'text-gray-400 hover:text-gray-600'}`}
            >
              <List size={20} />
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-4 shadow-sm border border-sr-line">
          <p className="text-sm text-sr-muted">Total Clinics</p>
          <p className="text-2xl font-bold text-sr-ink">{clinics.length}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-sr-line">
          <p className="text-sm text-sr-muted">Active</p>
          <p className="text-2xl font-bold text-sr-primary">
            {clinics.filter((c) => c.status !== 'Inactive').length}
          </p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-sr-line">
          <p className="text-sm text-sr-muted">Total Patients</p>
          <p className="text-2xl font-bold text-blue-600">{clinics.reduce((a, c) => a + c.patients, 0)}</p>
        </div>
        <div className="bg-white rounded-xl p-4 shadow-sm border border-sr-line">
          <p className="text-sm text-sr-muted">Total Physios</p>
          <p className="text-2xl font-bold text-purple-600">{clinics.reduce((a, c) => a + c.physios, 0)}</p>
        </div>
      </div>

      {/* Clinic cards */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl shadow-sm border border-sr-line p-12 text-center">
          <span className="inline-block text-gray-300 mb-4">
            <Building size={48} />
          </span>
          <h3 className="text-lg font-medium text-sr-ink mb-2">No clinics found</h3>
          <p className="text-sr-muted">Try adjusting your search or filters</p>
        </div>
      ) : (
        <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-4' : 'space-y-3'}>
          {filtered.map((c) => {
            const pctFull = Math.round((c.patients / maxPatients) * 100);
            return (
              <div
                key={c.id}
                onClick={() => setSelectedId(c.id)}
                className="bg-white rounded-xl shadow-sm border-2 border-sr-line p-5 cursor-pointer transition-all duration-200 hover:shadow-md hover:border-sr-primary/30"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 bg-sr-primary-soft text-sr-primary rounded-xl flex items-center justify-center shrink-0">
                      <Building size={24} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-sr-ink truncate">{c.name}</h3>
                      <span className="text-xs text-sr-muted uppercase tracking-wide">{c.city}</span>
                    </div>
                  </div>
                  <StatusPill status={c.status} />
                </div>

                <div className="grid grid-cols-3 gap-2 mb-4">
                  <div className="text-center">
                    <p className="text-lg font-bold text-sr-ink">{c.patients}</p>
                    <p className="text-[11px] text-sr-muted">Patients</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-bold text-sr-ink">{c.physios}</p>
                    <p className="text-[11px] text-sr-muted">Physios</p>
                  </div>
                  <div className="text-center">
                    <p className="text-lg font-bold" style={{ color: c.adherence >= 75 ? GREEN : '#c9821b' }}>
                      {c.adherence}%
                    </p>
                    <p className="text-[11px] text-sr-muted">Adherence</p>
                  </div>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-[11px] text-sr-muted">Caseload share</span>
                    <span className="text-[11px] font-semibold text-sr-primary">{pctFull}%</span>
                  </div>
                  <div className="h-2 bg-sr-page rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-sr-primary" style={{ width: `${pctFull}%` }} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ClinicDetailDrawer
        clinic={selected}
        maxPatients={maxPatients}
        onClose={() => setSelectedId(null)}
        onViewPatients={() => router.push(`/dashboard/${role}/patients`)}
      />
    </div>
  );
}

const ACTIVITY_ICON_BG: Record<string, string> = {
  session: 'bg-sr-green-soft text-sr-green',
  referral: 'bg-sr-blue-soft text-sr-blue',
  adherence: 'bg-sr-amber-soft text-sr-amber',
};

/**
 * A physio's row, expanded: who is on their caseload by name, and the most
 * recent activity from those patients (sessions logged, referrals raised) -
 * so "how many patients" and "what have they actually been doing" are both
 * one click away instead of needing a separate page per physio.
 */
function PhysioExpandedRow({ physio }: { physio: Physio }) {
  return (
    <div className="grid gap-5 py-1 sm:grid-cols-2">
      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: MUTED }}>
          Caseload ({physio.patients.length})
        </h4>
        {physio.patients.length === 0 ? (
          <p className="text-sm" style={{ color: MUTED }}>
            No patients assigned yet.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {physio.patients.map((p) => (
              <li
                key={p.id}
                className="inline-flex items-center rounded-full border bg-white px-2.5 py-1 text-xs font-medium"
                style={{ borderColor: BORDER, color: INK }}
              >
                {p.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: MUTED }}>
          Recent activity
        </h4>
        {physio.recentActivity.length === 0 ? (
          <p className="text-sm" style={{ color: MUTED }}>
            Nothing from their patients yet.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {physio.recentActivity.map((a, i) => (
              <li key={i} className="flex items-start gap-2.5 text-sm">
                <span
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${ACTIVITY_ICON_BG[a.type] ?? 'bg-sr-shelf text-sr-muted'}`}
                >
                  <Activity size={12} />
                </span>
                <span style={{ color: INK }}>
                  {a.message}
                  <span className="ml-1.5" style={{ color: MUTED }}>
                    · {a.time}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function PhysiosView({
  role = 'doctor' as Role,
  physios,
  manage,
}: {
  role?: Role;
  physios: Physio[];
  /** Wired for doctors only; the roster is read-only without it. */
  manage?: {
    invite: (draft: PhysioDraft) => Promise<PhysioActionState>;
    update: (uid: string, draft: PhysioDraft) => Promise<PhysioActionState>;
    remove: (uid: string) => Promise<PhysioActionState>;
    resend: (uid: string) => Promise<PhysioActionState>;
  };
}) {
  const [inviting, setInviting] = useState(false);
  const [editing, setEditing] = useState<PhysioFormValues | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const canInvite = Boolean(manage) && hasPermission(role, 'physios.invite');

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const run = (id: string, op: () => Promise<PhysioActionState>, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyId(id);
    op()
      .then((result) => setToast(result.message))
      .catch(() => setToast('Something went wrong. Please try again.'))
      .finally(() => setBusyId(null));
  };

  const columns: Column<Physio>[] = [
    {
      key: 'name',
      label: 'Physiotherapist',
      render: (r) => (
        <span className="inline-flex items-center" style={{ gap: '0.6rem', color: INK, fontWeight: 500 }}>
          <Avatar name={r.name} />
          {r.name}
        </span>
      ),
    },
    { key: 'email', label: 'Email' },
    { key: 'clinic', label: 'Clinic' },
    { key: 'specialization', label: 'Specialization' },
    {
      key: 'access',
      label: 'App access',
      render: (r) => (
        <span
          className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${
            r.access === 'reminder'
              ? 'bg-sr-purple-soft text-sr-purple'
              : r.access === 'both'
                ? 'bg-sr-blue-soft text-sr-blue'
                : 'bg-sr-green-soft text-sr-green'
          }`}
        >
          {ACCESS_LABELS[r.access]}
        </span>
      ),
    },
    { key: 'caseload', label: 'Caseload', align: 'right' },
    { key: 'adherence', label: 'Adherence', align: 'right', render: (r) => pct(r.adherence) },
    { key: 'status', label: 'Status', render: (r) => <StatusPill status={r.status} /> },
    ...(manage
      ? [
          {
            key: 'id',
            label: '',
            align: 'right',
            render: (r: Physio) => (
              <span className="inline-flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                <RowAction
                  label="Edit"
                  disabled={busyId === r.id}
                  onClick={() =>
                    setEditing({
                      uid: r.id,
                      name: r.name,
                      email: r.email,
                      clinic: r.clinic,
                      specialization: r.specialization,
                      caseload: r.manualCaseload,
                      access: r.access,
                    })
                  }
                />
                <RowAction
                  label="Resend"
                  disabled={busyId === r.id}
                  onClick={() => run(r.id, () => manage.resend(r.id))}
                />
                <RowAction
                  label="Remove"
                  tone="danger"
                  disabled={busyId === r.id}
                  onClick={() =>
                    run(
                      r.id,
                      () => manage.remove(r.id),
                      `Remove ${r.name}? They lose access immediately and their patients become unassigned.`
                    )
                  }
                />
              </span>
            ),
          } as Column<Physio>,
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Physiotherapists"
        description="The physios working your clinics. Invite new ones or reassign their caseload."
        action={
          canInvite ? (
            <PrimaryButton onClick={() => setInviting(true)}>Invite physiotherapist</PrimaryButton>
          ) : undefined
        }
      />
      <DataTable
        title="All physiotherapists"
        icon={UserCog}
        columns={columns}
        rows={physios}
        searchPlaceholder="Search physios..."
        emptyMessage="No physiotherapists assigned yet."
        getRowId={(r) => r.id}
        renderExpanded={(r) => <PhysioExpandedRow physio={r} />}
      />

      {manage && (
        <>
          <InvitePhysioModal
            open={inviting}
            onClose={() => setInviting(false)}
            onSubmit={async (draft) => {
              const result = await manage.invite(draft);
              if (result.ok) setToast(result.message);
              return result;
            }}
          />

          {editing && (
            <InvitePhysioModal
              key={editing.uid}
              open
              initial={editing}
              onClose={() => setEditing(null)}
              onSubmit={async (draft) => {
                const result = await manage.update(editing.uid as string, draft);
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
