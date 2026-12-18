/**
 * Clinic Detail drawer
 *
 * The portal's GymDetailDrawer in rehab terms: gradient header, icon tile with
 * name + city, status chip, three stat tiles, a capacity bar and info rows,
 * with a primary action in the footer.
 */

'use client';

import React from 'react';
import { Building, Eye, UserCog, Users, X } from '@/components/icons';
import type { Clinic } from '@/types/dashboard';

const PRIMARY = '#10b981';

function Row({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ size?: number }>;
  label: string;
  value: string | number;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="flex items-center gap-2 text-sr-muted">
        <Icon size={16} />
        {label}
      </span>
      <span className="font-medium text-sr-ink truncate max-w-[55%] text-right">{value}</span>
    </div>
  );
}

export default function ClinicDetailDrawer({
  clinic,
  maxPatients,
  onClose,
  onViewPatients,
}: {
  clinic: Clinic | null;
  maxPatients: number;
  onClose: () => void;
  onViewPatients: () => void;
}) {
  if (!clinic) return null;

  const pct = maxPatients ? Math.round((clinic.patients / maxPatients) * 100) : 0;
  const active = clinic.status !== 'Inactive';

  return (
    <>
      <div className="fixed inset-0 bg-black/20 z-40" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 w-full max-w-lg bg-white shadow-2xl z-50 flex flex-col">
        <div
          className="flex items-center justify-between px-6 py-4 text-white"
          style={{ background: 'linear-gradient(90deg, #059669 0%, #10b981 100%)' }}
        >
          <h2 className="text-lg font-bold">Clinic Details</h2>
          <button onClick={onClose} aria-label="Close" className="p-2 hover:bg-white/10 rounded-lg">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* header */}
          <div className="pb-4 border-b border-sr-line flex items-start gap-4">
            <div className="w-16 h-16 rounded-xl bg-sr-primary-soft text-sr-primary flex items-center justify-center shrink-0">
              <Building size={32} />
            </div>
            <div className="min-w-0">
              <h3 className="text-xl font-bold text-sr-ink truncate">{clinic.name}</h3>
              <p className="text-sm text-sr-muted">{clinic.city}</p>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${
                    active ? 'bg-green-100 text-green-700' : 'bg-sr-page text-sr-body'
                  }`}
                >
                  {active ? '🟢 ' : '⚪ '}
                  {clinic.status}
                </span>
                <span className="text-xs text-sr-muted">Adherence: {clinic.adherence}%</span>
              </div>
            </div>
          </div>

          {/* stats */}
          <div className="py-4 border-b border-sr-line grid grid-cols-3 gap-3">
            <div className="bg-sr-shelf rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-sr-ink">{clinic.patients}</p>
              <p className="text-xs text-sr-muted">Patients</p>
            </div>
            <div className="bg-sr-shelf rounded-lg p-3 text-center">
              <p className="text-2xl font-bold text-sr-ink">{clinic.physios}</p>
              <p className="text-xs text-sr-muted">Physios</p>
            </div>
            <div className="bg-sr-shelf rounded-lg p-3 text-center">
              <p className="text-2xl font-bold" style={{ color: PRIMARY }}>
                {clinic.adherence}%
              </p>
              <p className="text-xs text-sr-muted">Adherence</p>
            </div>
          </div>

          {/* caseload bar */}
          <div className="py-4 border-b border-sr-line">
            <div className="flex justify-between mb-1">
              <span className="text-xs text-sr-muted">Caseload share</span>
              <span className="text-xs font-semibold" style={{ color: PRIMARY }}>
                {pct}%
              </span>
            </div>
            <div className="h-2 bg-sr-page rounded-full overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: PRIMARY }} />
            </div>
          </div>

          {/* info rows */}
          <div className="py-4 space-y-3 text-sm">
            <Row icon={Building} label="Name" value={clinic.name} />
            <Row icon={Building} label="City" value={clinic.city} />
            <Row icon={UserCog} label="Physiotherapists" value={clinic.physios} />
            <Row icon={Users} label="Patients" value={clinic.patients} />
          </div>
        </div>

        <div className="border-t border-sr-line px-6 py-4">
          <button
            onClick={onViewPatients}
            className="w-full py-2.5 rounded-lg text-white font-medium transition flex items-center justify-center gap-2"
            style={{ backgroundColor: PRIMARY }}
          >
            <Eye size={16} /> View Patients
          </button>
        </div>
      </div>
    </>
  );
}
