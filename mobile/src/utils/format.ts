/** Formatage des montants, dates et libellés (langue française). */

export function formatFcfa(amount: number): string {
  const rounded = Math.round(Number.isFinite(amount) ? amount : 0);
  return `${rounded.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;
}

export function formatNumber(amount: number): string {
  return Math.round(Number.isFinite(amount) ? amount : 0)
    .toLocaleString('fr-FR')
    .replace(/\u202f|\u00a0/g, ' ');
}

const MONTHS_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Format a date-only string (YYYY-MM-DD) or ISO date as "12 janvier 2026". */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = parseDate(value);
  if (!date) return '—';
  return `${date.getUTCDate()} ${MONTHS_FR[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

/** Short date: "12 jan. 2026" */
export function formatShortDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = parseDate(value);
  if (!date) return '—';
  return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const d = `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
  const t = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  return `${d} à ${t}`;
}

function parseDate(value: string | Date): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly) return new Date(Date.UTC(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])));
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** YYYY-MM-DD of today (local time), used for date inputs and validations. */
export function todayDateString(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Add days to a YYYY-MM-DD date. */
export function addDays(dateString: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!match) return dateString;
  const d = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function initiatorName(firstName: string | null | undefined, lastName?: string | null): string {
  const full = [firstName, lastName].filter(Boolean).join(' ').trim();
  return full || 'Membre';
}

export function frequencyLabel(frequency: string | null | undefined): string {
  switch (frequency) {
    case 'DAILY':
      return 'Chaque jour';
    case 'WEEKLY':
      return 'Chaque semaine';
    case 'BIWEEKLY':
      return 'Toutes les 2 semaines';
    case 'MONTHLY':
      return 'Chaque mois';
    default:
      return '—';
  }
}

export function operatorLabel(operator: string | null | undefined): string {
  switch (operator) {
    case 'MTN_MOMO':
      return 'MTN Mobile Money';
    case 'AIRTEL_MONEY':
      return 'Airtel Money';
    default:
      return 'Mobile Money';
  }
}
