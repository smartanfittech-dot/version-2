/**
 * Smartan Rehab - Dashboard widgets
 *
 * The stat card, welcome banner, panel and sessions chart the portal's
 * head-coach and trainer dashboards duplicate between them — shared here, in
 * Smartan brand colors instead of the portal's emerald.
 */

'use client';

import React from 'react';
import type { IconProps } from '@/components/icons';

// The Smartan Rehab wireflow palette - the same values as the `sr-*` theme
// colours in globals.css, for the components still styled inline.
export const TEAL = '#10806C';
export const INK = '#1A1F1E';
export const MUTED = '#6B7572';
export const BORDER = '#E3E8E6';
export const GREEN = '#10806C';

export function Panel({
  title,
  icon: Icon,
  subtitle,
  action,
  children,
}: {
  title: string;
  icon?: React.ComponentType<IconProps>;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-sr-line bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sr-line px-4 py-3.5">
        <div className="flex items-center" style={{ gap: '0.6rem' }}>
          {Icon && (
            <span style={{ color: GREEN, display: 'flex' }}>
              <Icon size={18} />
            </span>
          )}
          <div>
            <h2 className="text-[15px] font-semibold text-sr-ink">{title}</h2>
            {subtitle && <p className="text-xs text-sr-muted">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function StatCard({
  icon: Icon,
  title,
  value,
  subtitle,
}: {
  icon: React.ComponentType<IconProps>;
  title: string;
  value: string | number;
  subtitle?: string;
}) {
  return (
    <div
      className="flex items-center"
      style={{
        gap: '1rem',
        backgroundColor: '#ffffff',
        borderRadius: '14px',
        border: `1px solid ${BORDER}`,
        padding: '1.15rem',
      }}
    >
      <span
        className="flex items-center justify-center"
        style={{
          flex: '0 0 auto',
          width: '48px',
          height: '48px',
          borderRadius: '50%',
          backgroundColor: '#eef8f1',
          color: GREEN,
        }}
      >
        <Icon size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <p style={{ fontSize: '0.82rem', color: MUTED }}>{title}</p>
        <p className="font-bold" style={{ fontSize: '1.6rem', color: INK, marginTop: '0.1rem' }}>
          {value}
        </p>
        {subtitle && (
          <p style={{ fontSize: '0.72rem', color: '#a4b5af', marginTop: '0.1rem' }}>{subtitle}</p>
        )}
      </div>
    </div>
  );
}

export function WelcomeBanner({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div
      className="relative overflow-hidden"
      style={{
        borderRadius: '18px',
        padding: '1.75rem',
        color: '#ffffff',
        background: `linear-gradient(120deg, ${TEAL} 0%, #12463a 55%, #1a5f47 100%)`,
      }}
    >
      <div style={{ position: 'relative', zIndex: 1 }}>
        <h1 className="font-bold" style={{ fontSize: '1.5rem' }}>
          {title}
        </h1>
        <p style={{ marginTop: '0.35rem', color: '#bfe0d2', fontSize: '0.95rem' }}>{subtitle}</p>
      </div>
      <svg
        aria-hidden="true"
        viewBox="0 0 300 120"
        preserveAspectRatio="xMidYMid meet"
        className="absolute hidden sm:block"
        style={{ right: '1rem', top: 0, height: '100%', width: '18rem', opacity: 0.3 }}
      >
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect
            key={i}
            x={150 + i * 20}
            y={90 - i * 11}
            width="11"
            height={i * 11 + 12}
            rx="2"
            fill="white"
            fillOpacity="0.35"
          />
        ))}
        <path
          d="M20 95 L70 70 L110 80 L160 45 L210 55 L270 18"
          stroke="white"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M255 18 L270 18 L270 33"
          stroke="white"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/**
 * Sessions line chart with a soft area fill. In longer ranges (15/30 days) the
 * per-point markers and value labels are thinned so the axis stays readable;
 * `labels[i] === ''` hides that x-axis tick.
 */
export function SessionsChart({
  data = [],
  labels = [],
  gradientId = 'sessions-area',
}: {
  data: number[];
  labels: string[];
  gradientId?: string;
}) {
  if (!data.length) {
    return (
      <div className="flex items-center justify-center" style={{ height: 220, color: MUTED, fontSize: '0.85rem' }}>
        No session data
      </div>
    );
  }

  const w = 560;
  const h = 220;
  const padX = 28;
  const padTop = 28;
  const padBottom = 30;
  const dense = data.length > 10;
  const max = Math.max(4, ...data);
  const stepX = data.length > 1 ? (w - padX * 2) / (data.length - 1) : 0;
  const X = (i: number) => padX + i * stepX;
  const Y = (v: number) => padTop + (1 - v / max) * (h - padTop - padBottom);
  const linePts = data.map((v, i) => `${X(i)},${Y(v)}`).join(' ');
  const areaPts = `${X(0)},${h - padBottom} ${linePts} ${X(data.length - 1)},${h - padBottom}`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={GREEN} stopOpacity="0.25" />
          <stop offset="100%" stopColor={GREEN} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPts} fill={`url(#${gradientId})`} />
      <polyline
        points={linePts}
        fill="none"
        stroke={GREEN}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {data.map((v, i) => (
        <g key={i}>
          {(!dense || labels[i] || v > 0) && (
            <circle
              cx={X(i)}
              cy={Y(v)}
              r={dense ? 2.5 : 4}
              fill={GREEN}
              stroke="#fff"
              strokeWidth={dense ? 1.5 : 2}
            />
          )}
          {(!dense || labels[i]) && v > 0 && (
            <text x={X(i)} y={Y(v) - 10} textAnchor="middle" fill="#4a6961" fontSize="11" fontWeight="600">
              {v}
            </text>
          )}
          {labels[i] && (
            <text x={X(i)} y={h - 10} textAnchor="middle" fill="#a4b5af" fontSize="11">
              {labels[i]}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

/** Build day labels for a range, thinned the way the portal charts do. */
export function buildDayLabels(rangeDays: number, today: Date): string[] {
  const every = rangeDays <= 7 ? 1 : rangeDays <= 15 ? 2 : 5;
  return Array.from({ length: rangeDays }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (rangeDays - 1 - i));
    if (i % every !== 0) return '';
    return rangeDays <= 7
      ? d.toLocaleDateString(undefined, { weekday: 'short' })
      : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  });
}

export const tableHeadStyle: React.CSSProperties = {
  textAlign: 'left',
  padding: '0.7rem 1rem',
  fontSize: '0.75rem',
  fontWeight: 500,
  color: MUTED,
  whiteSpace: 'nowrap',
};

export const tableCellStyle: React.CSSProperties = {
  padding: '0.85rem 1rem',
  fontSize: '0.875rem',
  color: '#3F4745',
  borderTop: `1px solid ${BORDER}`,
};
