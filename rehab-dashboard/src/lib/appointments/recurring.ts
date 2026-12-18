import type { Recurrence } from './schema';

/**
 * Generate array of dates for recurring appointments.
 *
 * Rules:
 * - 'once': Returns only the start date
 * - 'weekly': Every 7 days for DEFAULT_WEEKS_TO_GENERATE weeks
 * - '3x_week': Monday, Wednesday, Friday of each week
 * - 'custom': Specific days of week (e.g., [1,3,5] for Mon/Wed/Fri)
 *
 * @param startDate - YYYY-MM-DD start date
 * @param recurrence - Recurrence configuration
 * @returns Array of YYYY-MM-DD date strings sorted chronologically
 */
export function generateRecurringSeries(
  startDate: string,
  recurrence: Recurrence | null
): string[] {
  // One-time appointment
  if (!recurrence || recurrence.type === 'once') {
    return [startDate];
  }

  const start = parseDate(startDate);
  const endDate = recurrence.endDate
    ? parseDate(recurrence.endDate)
    : getDefaultEndDate(start);

  const dates: string[] = [];

  switch (recurrence.type) {
    case 'weekly':
      dates.push(...generateWeeklyDates(start, endDate));
      break;

    case '3x_week':
      dates.push(...generate3xWeekDates(start, endDate));
      break;

    case 'custom':
      if (!recurrence.daysOfWeek || recurrence.daysOfWeek.length === 0) {
        throw new Error('Custom recurrence requires daysOfWeek array');
      }
      dates.push(...generateCustomDates(start, endDate, recurrence.daysOfWeek));
      break;

    default:
      throw new Error(`Unknown recurrence type: ${recurrence.type}`);
  }

  return dates;
}

/**
 * Generate weekly recurring dates (every 7 days)
 */
function generateWeeklyDates(start: Date, end: Date): string[] {
  const dates: string[] = [];
  const current = new Date(start);

  while (current <= end) {
    dates.push(formatDate(current));
    current.setDate(current.getDate() + 7);
  }

  return dates;
}

/**
 * Generate 3x per week dates (Monday, Wednesday, Friday)
 */
function generate3xWeekDates(start: Date, end: Date): string[] {
  // Monday=1, Wednesday=3, Friday=5
  return generateCustomDates(start, end, [1, 3, 5]);
}

/**
 * Generate custom recurring dates based on days of week
 *
 * @param start - Start date
 * @param end - End date
 * @param daysOfWeek - Array of day numbers (1=Monday, 7=Sunday)
 */
function generateCustomDates(start: Date, end: Date, daysOfWeek: number[]): string[] {
  const dates: string[] = [];

  // Validate daysOfWeek
  if (daysOfWeek.some(d => d < 1 || d > 7)) {
    throw new Error('daysOfWeek must be between 1 (Monday) and 7 (Sunday)');
  }

  // Get the start of the week containing start date (Monday)
  const weekStart = getWeekStart(start);
  const current = new Date(weekStart);

  while (current <= end) {
    // For each day of week in the configuration
    for (const dayNum of daysOfWeek) {
      const candidateDate = new Date(current);
      // dayNum - 1 because Monday = day 0 in our week
      candidateDate.setDate(current.getDate() + (dayNum - 1));

      // Only include if >= start and <= end
      if (candidateDate >= start && candidateDate <= end) {
        dates.push(formatDate(candidateDate));
      }
    }

    // Move to next week
    current.setDate(current.getDate() + 7);
  }

  // Sort chronologically and remove duplicates
  return Array.from(new Set(dates)).sort();
}

/**
 * Get Monday of the week containing the given date
 */
function getWeekStart(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
  const diff = day === 0 ? 6 : day - 1; // Days since Monday
  d.setDate(d.getDate() - diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * Get default end date (DEFAULT_WEEKS_TO_GENERATE weeks from start)
 */
function getDefaultEndDate(start: Date): Date {
  const end = new Date(start);
  end.setDate(end.getDate() + (DEFAULT_WEEKS_TO_GENERATE * 7));
  return end;
}

/**
 * Parse YYYY-MM-DD string to Date object
 */
function parseDate(dateStr: string): Date {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

/**
 * Format Date to YYYY-MM-DD string
 */
function formatDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Default number of weeks to generate for recurring appointments
 * (4 weeks = 1 month)
 */
const DEFAULT_WEEKS_TO_GENERATE = 4;

/**
 * Get human-readable description of recurrence pattern
 */
export function getRecurrenceDescription(recurrence: Recurrence | null): string {
  if (!recurrence || recurrence.type === 'once') {
    return 'One-time appointment';
  }

  const endDesc = recurrence.endDate ? ` until ${recurrence.endDate}` : '';

  switch (recurrence.type) {
    case 'weekly':
      return `Every week${endDesc}`;

    case '3x_week':
      return `3× per week (Mon/Wed/Fri)${endDesc}`;

    case 'custom': {
      if (!recurrence.daysOfWeek || recurrence.daysOfWeek.length === 0) {
        return 'Custom schedule';
      }
      const dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const days = recurrence.daysOfWeek
        .map(d => dayNames[d - 1])
        .join(', ');
      return `Every ${days}${endDesc}`;
    }

    default:
      return 'Recurring appointment';
  }
}
