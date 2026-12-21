export type Frequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

export const FREQUENCIES: Frequency[] = ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];

/** Parse YYYY-MM-DD as a UTC date. Throws on invalid input. */
export function parseDateOnly(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid date: ${value}`);
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid date: ${value}`);
  return date;
}

export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function todayDateString(now = new Date()): string {
  return formatDateOnly(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
}

export function addMonthsClamped(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const day = date.getUTCDate();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, lastDay)));
}

/** Date of period/turn number `index` (0-based) for a cycle starting at `startDate`. */
export function periodDate(startDate: string, index: number, frequency: Frequency): string {
  const start = parseDateOnly(startDate);
  let result: Date;
  switch (frequency) {
    case 'DAILY':
      result = new Date(start.getTime() + index * 86400000);
      break;
    case 'WEEKLY':
      result = new Date(start.getTime() + index * 7 * 86400000);
      break;
    case 'BIWEEKLY':
      result = new Date(start.getTime() + index * 14 * 86400000);
      break;
    case 'MONTHLY':
      result = addMonthsClamped(start, index);
      break;
    default:
      throw new Error(`Unsupported frequency: ${frequency satisfies never}`);
  }
  return formatDateOnly(result);
}

/** Dates of all periods for a cycle with `totalHeads` periods. */
export function periodDates(startDate: string, frequency: Frequency, totalHeads: number): string[] {
  const dates: string[] = [];
  for (let i = 0; i < totalHeads; i += 1) {
    dates.push(periodDate(startDate, i, frequency));
  }
  return dates;
}
