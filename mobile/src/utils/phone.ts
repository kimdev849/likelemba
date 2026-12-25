import type { Operator } from '@/types/api';
import { t } from '@/i18n';

/** phone helpers — mirrored from the backend rules (Congo +242 by default). */

const COUNTRY_DIAL_CODES: Record<string, string> = {
  CG: '+242',
  CD: '+243',
  CM: '+237',
  GA: '+241',
  SN: '+221',
  CI: '+225',
};

export function normalizePhone(raw: string, countryCode = 'CG'): string {
  const trimmed = String(raw ?? '').trim();
  let digits = trimmed.replace(/[^\d+]/g, '');
  if (!digits) throw new Error(t('errPhoneInvalid'));
  if (digits.startsWith('+')) {
    digits = '+' + digits.slice(1).replace(/\D/g, '');
  } else {
    const dial = COUNTRY_DIAL_CODES[countryCode] ?? COUNTRY_DIAL_CODES.CG;
    const dialDigits = dial.replace('+', '');
    if (digits.startsWith(dialDigits)) {
      digits = '+' + digits;
    } else {
      // Local numbers keep their leading 0 after the country code (+242 06...).
      digits = dial + digits;
    }
  }
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) {
    throw new Error(t('errPhoneInvalid'));
  }
  return digits;
}

export function detectOperator(phone: string): Operator | null {
  if (!phone.startsWith('+242')) return null;
  const local = phone.slice(4);
  if (local.startsWith('05') || local.startsWith('06')) return 'MTN_MOMO';
  if (local.startsWith('04')) return 'AIRTEL_MONEY';
  return null;
}

export function maskPhone(phone: string): string {
  if (phone.length <= 6) return '****';
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}
