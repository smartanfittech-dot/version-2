/**
 * Report export
 *
 * The viewer's "Report" button: every check the protocol ran over this take,
 * worst first, as a CSV a reviewer can attach to notes or open in a sheet.
 *
 * Pure, so the escaping is tested rather than eyeballed — check messages carry
 * commas and quotes routinely ("Knee past toes, both sides").
 */

import type { ClipAnalysis } from '@/lib/sessions/analysis';

const TIER_LABEL: Record<string, string> = {
  need: 'Must correct',
  good: 'Monitor',
  extra: 'Additional',
};

const HEADERS = [
  'Check',
  'Group',
  'Tier',
  'Violated frames',
  'Total frames',
  'Violation %',
  'Worst',
  'Unit',
  'Limit',
  'Message',
];

/** RFC 4180: quote anything holding a comma, quote or newline; double inner quotes. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function reportCsv(analysis: ClipAnalysis | null): string {
  const rows: string[] = [HEADERS.map(csvCell).join(',')];

  const checks = [...(analysis?.summary?.constraints ?? [])].sort(
    (a, b) => b.violation_pct - a.violation_pct
  );

  for (const c of checks) {
    rows.push(
      [
        c.key,
        c.group,
        TIER_LABEL[c.tier] ?? c.tier,
        c.violated_frames,
        c.total_frames,
        Number.isFinite(c.violation_pct) ? c.violation_pct.toFixed(1) : '',
        Number.isFinite(c.worst) ? c.worst : '',
        c.unit,
        c.limit,
        c.message,
      ]
        .map(csvCell)
        .join(',')
    );
  }

  return `${rows.join('\r\n')}\r\n`;
}

/** A filename that sorts by take and says what it is. */
export function reportFilename(patient: string, exercise: string): string {
  const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return `${slug(patient) || 'patient'}-${slug(exercise) || 'clip'}-report.csv`;
}
