/**
 * All timestamps are stored in UTC. Business dates and report boundaries are
 * rendered in the tenant timezone (default Asia/Jakarta, ASSUMPTION).
 */

const offsetCache = new Map<string, number>();

export function validateTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function partsInZone(instant: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

/** Offset in minutes (local time = UTC + offset) for an instant. */
export function offsetMinutes(instant: Date, timezone: string): number {
  const key = `${timezone}:${Math.floor(instant.getTime() / 3_600_000)}`;
  const cached = offsetCache.get(key);
  if (cached !== undefined) return cached;
  const p = partsInZone(instant, timezone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const rounded = Math.floor(instant.getTime() / 1000) * 1000;
  const offset = Math.round((asUtc - rounded) / 60_000);
  offsetCache.set(key, offset);
  return offset;
}

/** Business date string (YYYY-MM-DD) for an instant in the tenant timezone. */
export function businessDate(instant: Date, timezone: string, cutoffHour = 0): string {
  const shifted = new Date(instant.getTime() - cutoffHour * 3_600_000);
  const p = partsInZone(shifted, timezone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** UTC bounds [start, end) for an inclusive business date range with cutoff. */
export function businessDateRange(
  fromDate: string,
  toDate: string,
  timezone: string,
  cutoffHour = 0,
): { start: Date; end: Date } {
  const localMidnight = (date: string): Date => {
    const [y, m, d] = date.split('-').map(Number);
    const naiveUtc = Date.UTC(y, m - 1, d, cutoffHour);
    const offset = offsetMinutes(new Date(naiveUtc), timezone);
    let utc = naiveUtc - offset * 60_000;
    // Second pass handles offsets that differ between the guess and real instant.
    const offset2 = offsetMinutes(new Date(utc), timezone);
    utc = naiveUtc - offset2 * 60_000;
    return new Date(utc);
  };
  const start = localMidnight(fromDate);
  const [y, m, d] = toDate.split('-').map(Number);
  const end = localMidnight(`${y}-${String(m).padStart(2, '0')}-${String(d + 1).padStart(2, '0')}`);
  return { start, end };
}

export function formatDateTime(iso: string | Date, timezone: string): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: timezone,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
