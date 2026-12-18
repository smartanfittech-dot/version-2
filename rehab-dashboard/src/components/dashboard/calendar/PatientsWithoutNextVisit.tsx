'use client';

interface PatientWithoutVisit {
  uid: string;
  name: string;
  lastVisit: string | null;
}

interface PatientsWithoutNextVisitProps {
  patients: PatientWithoutVisit[];
  onSchedule: (patientUid: string) => void;
}

/** Tint per initial, so the list reads like the wireflow's coloured avatars. */
const AVATAR_TONES = [
  'bg-[#FDECEC] text-[#C8372D]',
  'bg-[#E3F3EF] text-[#0B6B5A]',
  'bg-[#F1EAFD] text-[#6D3FD1]',
  'bg-[#FDF1E3] text-[#B8660B]',
  'bg-[#E7F0FB] text-[#2A6FBF]',
];

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('') || '?';
}

/** Caseload patients with nothing booked ahead. */
export default function PatientsWithoutNextVisit({
  patients,
  onSchedule,
}: PatientsWithoutNextVisitProps) {
  return (
    <section className="rounded-xl border border-[#E3E8E6] bg-white">
      <h3 className="px-4 pb-2 pt-4 text-[15px] font-semibold text-[#1A1F1E]">Patients without a next visit</h3>

      {patients.length === 0 ? (
        <p className="px-4 pb-5 text-sm text-[#6B7572]">Every patient has a visit booked.</p>
      ) : (
        <ul className="divide-y divide-[#E3E8E6]">
          {patients.map((patient) => {
            const lastVisit = patient.lastVisit ? new Date(patient.lastVisit) : null;
            const tone = AVATAR_TONES[(patient.name.charCodeAt(0) || 0) % AVATAR_TONES.length];

            return (
              <li key={patient.uid} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-xs font-semibold ${tone}`}
                >
                  {initials(patient.name)}
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[#1A1F1E]">{patient.name}</p>
                  <p className="text-xs text-[#6B7572]">
                    {lastVisit
                      ? `Last seen ${lastVisit.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`
                      : 'No visits yet'}
                  </p>
                </div>

                {/* Filled for someone who has fallen out of care, outlined for a newcomer. */}
                <button
                  type="button"
                  onClick={() => onSchedule(patient.uid)}
                  className={
                    lastVisit
                      ? 'rounded-lg bg-[#10806C] px-3 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-[#0B6B5A]'
                      : 'rounded-lg border border-[#D5DCDA] bg-white px-3 py-1.5 text-sm font-semibold text-[#1A1F1E] transition-colors hover:bg-[#F3F6F5]'
                  }
                >
                  Schedule
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
