/**
 * Smartan Rehab - Dashboard page primitives
 *
 * Page header, searchable data table, status pill, card grid and empty state —
 * the pieces every list page under /dashboard is built from.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Panel, BORDER, GREEN, INK, MUTED, tableCellStyle, tableHeadStyle } from './widgets';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search } from '@/components/icons';
import type { IconProps } from '@/components/icons';

export { BORDER, GREEN, INK, MUTED, Panel };

/**
 * The page's white top bar, as in the wireflow: title and a short subtitle on
 * the left, the page's actions on the right. It pulls itself up and out into
 * the dashboard's padding (see DashboardChrome) so it spans the content edge
 * to edge and sits flush against the top.
 */
export function PageHeader({
  title,
  description,
  action,
  center,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** Sits in the middle of the bar, between the title and the actions. */
  center?: React.ReactNode;
}) {
  const heading = (
    <div className="min-w-0">
      <h1 className="text-[22px] font-bold leading-tight tracking-tight text-sr-ink">{title}</h1>
      {description && <p className="mt-0.5 max-w-[70ch] text-[13px] text-sr-muted">{description}</p>}
    </div>
  );

  if (center) {
    return (
      <div className="-mx-4 -mt-6 mb-6 grid grid-cols-[1fr_auto] items-center gap-3 border-b border-sr-line bg-white px-4 py-4 sm:-mx-6 sm:px-6 md:grid-cols-[1fr_auto_1fr]">
        {heading}
        <div className="col-span-2 row-start-2 flex justify-center md:col-span-1 md:col-start-2 md:row-start-1">
          {center}
        </div>
        <div className="col-start-2 row-start-1 flex flex-wrap items-center justify-end gap-2 md:col-start-3">
          {action}
        </div>
      </div>
    );
  }

  return (
    <div className="-mx-4 -mt-6 mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-sr-line bg-white px-4 py-4 sm:-mx-6 sm:px-6">
      {heading}
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** Filled teal - the one primary action on a screen. */
export function PrimaryButton({
  children,
  onClick,
  type = 'button',
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  /** 'submit' when the button drives a surrounding form. */
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg bg-sr-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sr-primary-hover disabled:opacity-60"
    >
      {children}
    </button>
  );
}

/** White with a hairline border - every action that is not the primary one. */
export function SecondaryButton({
  children,
  onClick,
  type = 'button',
  disabled,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg border border-sr-control bg-white px-4 py-2.5 text-sm font-semibold text-sr-ink transition-colors hover:bg-sr-shelf disabled:opacity-60"
    >
      {children}
    </button>
  );
}

/*
 * Status pill tones, the wireflow's six: red "needs attention", purple "not
 * improving", amber "off schedule", green "on track", blue "new", grey
 * "completed". The labels stay whatever the data says; only the colour is
 * chosen here.
 */
const TONE = {
  red: 'bg-sr-red-soft text-sr-red',
  purple: 'bg-sr-purple-soft text-sr-purple',
  amber: 'bg-sr-amber-soft text-sr-amber',
  green: 'bg-sr-green-soft text-sr-green',
  blue: 'bg-sr-blue-soft text-sr-blue',
  grey: 'bg-sr-grey-soft text-sr-muted',
} as const;

const STATUS_TONES: Record<string, keyof typeof TONE> = {
  active: 'green',
  completed: 'grey',
  accepted: 'green',
  resolved: 'green',
  published: 'green',
  'on track': 'green',
  approved: 'green',

  'in progress': 'blue',
  open: 'blue',
  scheduled: 'blue',
  invited: 'blue',
  new: 'blue',
  'not started': 'blue',

  draft: 'grey',
  discharged: 'grey',
  inactive: 'grey',
  cancelled: 'grey',

  pending: 'amber',
  review: 'amber',
  'off schedule': 'amber',

  'at risk': 'red',
  'needs attention': 'red',
  missed: 'red',
  declined: 'red',
  rejected: 'red',

  'not improving': 'purple',
};

export function StatusPill({ status }: { status: string }) {
  const tone = TONE[STATUS_TONES[status.toLowerCase()] ?? 'grey'];
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${tone}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

const AVATAR_TONES = [TONE.green, TONE.red, TONE.purple, TONE.amber, TONE.blue];

/**
 * Two-letter initials on a soft tint, as the wireflow's patient rows - or, if
 * `photoUrl` is set, their actual photo instead.
 */
export function Avatar({
  name,
  photoUrl,
  size = 'sm',
}: {
  name: string;
  /** Falls back to initials when absent, or when the image fails to load. */
  photoUrl?: string;
  size?: 'sm' | 'lg';
}) {
  const [broken, setBroken] = useState(false);
  const letters =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?';
  const tone = AVATAR_TONES[(name.charCodeAt(0) || 0) % AVATAR_TONES.length];
  const sizeClass = size === 'lg' ? 'h-14 w-14 text-lg' : 'h-8 w-8 text-xs';

  if (photoUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt=""
        className={`${sizeClass} flex-shrink-0 rounded-lg object-cover`}
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span
      className={`inline-flex ${sizeClass} flex-shrink-0 items-center justify-center rounded-lg font-semibold ${tone}`}
    >
      {letters}
    </span>
  );
}

export function EmptyState({ message }: { message: string }) {
  return <div className="px-4 py-12 text-center text-sm text-sr-muted">{message}</div>;
}

export interface Column<T> {
  key: keyof T & string;
  label: string;
  align?: 'left' | 'right';
  render?: (row: T) => React.ReactNode;
  /** Lets the column header sort the table by this field. */
  sortable?: boolean;
  /**
   * The value to sort by, when it is not simply `row[column.key]` - e.g. a
   * numeric exercise ID held as a string. Falls back to `row[column.key]`.
   */
  sortValue?: (row: T) => string | number;
}

/**
 * Panel-wrapped table with client-side search across every string cell.
 */
export function DataTable<T extends object>({
  title,
  icon,
  columns,
  rows,
  searchPlaceholder = 'Search...',
  emptyMessage = 'Nothing here yet.',
  onRowClick,
  filters,
  getRowId,
  renderExpanded,
}: {
  title: string;
  icon?: React.ComponentType<IconProps>;
  columns: Column<T>[];
  rows: T[];
  searchPlaceholder?: string;
  emptyMessage?: string;
  onRowClick?: (row: T) => void;
  /** Extra controls (e.g. a status/category dropdown) shown next to the search box. */
  filters?: React.ReactNode;
  /** Identifies a row for expansion tracking. Defaults to its index when omitted. */
  getRowId?: (row: T) => string;
  /**
   * When set, every row gets a leading chevron; clicking the row (or the
   * chevron) toggles an extra row directly below it holding whatever this
   * returns. Only one row is expanded at a time.
   */
  renderExpanded?: (row: T) => React.ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateTableScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };

  const scrollTable = (dir: -1 | 1) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      Object.values(row as Record<string, unknown>).some(
        // Skips an image/photo URL: it is a string field like any other, so
        // without this a short query (an id like "11", a muscle like "hip")
        // regularly matches by coincidence inside the long Storage URL
        // instead of the row's own words - noise that makes id/name search
        // look broken even though it is technically scanning that field too.
        (v) => typeof v === 'string' && !v.startsWith('http') && v.toLowerCase().includes(q)
      )
    );
  }, [rows, query]);

  const sorted = useMemo(() => {
    if (!sort) return filtered;
    const column = columns.find((c) => c.key === sort.key);
    if (!column) return filtered;
    const value = (row: T) => column.sortValue?.(row) ?? (row as Record<string, unknown>)[column.key];

    const copy = [...filtered];
    copy.sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      const cmp =
        typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true });
      return sort.dir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [filtered, sort, columns]);

  // Clicking a sortable header cycles ascending -> descending -> unsorted;
  // clicking a different column starts it fresh at ascending.
  const toggleSort = (key: string) =>
    setSort((cur) => {
      if (cur?.key !== key) return { key, dir: 'asc' };
      if (cur.dir === 'asc') return { key, dir: 'desc' };
      return null;
    });

  useEffect(() => {
    updateTableScroll();
    const el = scrollRef.current;
    if (!el) return;
    const onResize = () => updateTableScroll();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [sorted, columns]);

  return (
    <Panel
      title={title}
      icon={icon}
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sr-muted"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="min-w-55 rounded-lg border border-sr-control bg-white py-2 pl-9 pr-3 text-[13px] text-sr-ink outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20"
            />
          </div>
          {filters}
          {(canScrollLeft || canScrollRight) && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => scrollTable(-1)}
                disabled={!canScrollLeft}
                aria-label="Scroll table left"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-sr-control bg-white text-sr-body hover:bg-sr-shelf disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => scrollTable(1)}
                disabled={!canScrollRight}
                aria-label="Scroll table right"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-sr-control bg-white text-sr-body hover:bg-sr-shelf disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </div>
      }
    >
      {sorted.length === 0 ? (
        <EmptyState message={query ? `No matches for "${query}".` : emptyMessage} />
      ) : (
        <div ref={scrollRef} onScroll={updateTableScroll} style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${BORDER}` }}>
                {renderExpanded && <th style={{ ...tableHeadStyle, width: 32 }} aria-hidden />}
                {columns.map((c, ci) => (
                  <th key={`${c.key}-${ci}`} style={{ ...tableHeadStyle, textAlign: c.align || 'left' }}>
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className="inline-flex items-center gap-1 hover:text-sr-ink"
                        aria-label={`Sort by ${c.label}`}
                      >
                        {c.label}
                        {sort?.key === c.key ? (
                          sort.dir === 'asc' ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                        ) : (
                          <ChevronUp size={12} className="opacity-0" />
                        )}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((row, i) => {
                const rowId = getRowId ? getRowId(row) : String(i);
                const expanded = renderExpanded ? expandedId === rowId : false;
                const toggle = () => setExpandedId((cur) => (cur === rowId ? null : rowId));
                return (
                  <React.Fragment key={rowId}>
                    <tr
                      onClick={() => {
                        onRowClick?.(row);
                        if (renderExpanded) toggle();
                      }}
                      className="transition-colors hover:bg-sr-shelf"
                      style={{ cursor: onRowClick || renderExpanded ? 'pointer' : 'default' }}
                    >
                      {renderExpanded && (
                        <td style={{ ...tableCellStyle, color: MUTED }}>
                          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                        </td>
                      )}
                      {columns.map((c, ci) => (
                        <td key={`${c.key}-${ci}`} style={{ ...tableCellStyle, textAlign: c.align || 'left' }}>
                          {c.render
                            ? c.render(row)
                            : String((row as Record<string, unknown>)[c.key] ?? '')}
                        </td>
                      ))}
                    </tr>
                    {expanded && (
                      <tr>
                        <td
                          colSpan={columns.length + 1}
                          style={{ ...tableCellStyle, background: '#FAFBFA', cursor: 'default' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {renderExpanded!(row)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export function CardGrid({ children }: { children: React.ReactNode }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
        gap: '1rem',
      }}
    >
      {children}
    </div>
  );
}

export function InfoCard({
  title,
  subtitle,
  meta,
  footer,
}: {
  title: string;
  subtitle?: string;
  meta?: { label: string; value: string | number }[];
  footer?: React.ReactNode;
}) {
  return (
    <div
      style={{
        backgroundColor: '#ffffff',
        border: `1px solid ${BORDER}`,
        borderRadius: '14px',
        padding: '1.15rem',
      }}
    >
      <h3 className="font-semibold" style={{ fontSize: '1rem', color: INK }}>
        {title}
      </h3>
      {subtitle && (
        <p style={{ fontSize: '0.8rem', color: MUTED, marginTop: '0.2rem' }}>{subtitle}</p>
      )}
      {meta && (
        <div className="flex" style={{ gap: '1.25rem', marginTop: '1rem', flexWrap: 'wrap' }}>
          {meta.map((m) => (
            <div key={m.label}>
              <p className="font-bold" style={{ fontSize: '1.1rem', color: INK }}>
                {m.value}
              </p>
              <p style={{ fontSize: '0.72rem', color: MUTED }}>{m.label}</p>
            </div>
          ))}
        </div>
      )}
      {footer && <div style={{ marginTop: '1rem' }}>{footer}</div>}
    </div>
  );
}

/** Simple labelled form row used by the settings pages. */
export function Field({
  label,
  defaultValue,
  type = 'text',
  hint,
  name,
  readOnly,
}: {
  label: string;
  defaultValue?: string;
  type?: string;
  hint?: string;
  /** Required for the value to be submitted with a surrounding form. */
  name?: string;
  readOnly?: boolean;
}) {
  return (
    <label style={{ display: 'block', marginBottom: '1.15rem' }}>
      <span className="block font-semibold" style={{ fontSize: '0.85rem', color: INK, marginBottom: '0.4rem' }}>
        {label}
      </span>
      <input
        type={type}
        name={name}
        defaultValue={defaultValue}
        readOnly={readOnly}
        className={`w-full max-w-[420px] rounded-lg border border-sr-control px-3 py-2.5 text-sm outline-none focus:border-sr-primary focus:ring-2 focus:ring-sr-primary/20 ${
          readOnly ? 'bg-sr-shelf text-sr-muted' : 'bg-white text-sr-ink'
        }`}
      />
      {hint && (
        <span className="block" style={{ fontSize: '0.75rem', color: MUTED, marginTop: '0.35rem' }}>
          {hint}
        </span>
      )}
    </label>
  );
}

export function ToggleRow({
  label,
  description,
  defaultChecked,
}: {
  label: string;
  description: string;
  defaultChecked?: boolean;
}) {
  return (
    <label
      className="flex items-start justify-between"
      style={{ gap: '1rem', padding: '0.9rem 0', borderTop: `1px solid ${BORDER}`, cursor: 'pointer' }}
    >
      <span>
        <span className="block font-medium" style={{ fontSize: '0.88rem', color: INK }}>
          {label}
        </span>
        <span className="block" style={{ fontSize: '0.78rem', color: MUTED, marginTop: '0.15rem' }}>
          {description}
        </span>
      </span>
      <input
        type="checkbox"
        defaultChecked={defaultChecked}
        className="mt-0.5 h-[18px] w-[18px] accent-sr-primary"
      />
    </label>
  );
}
