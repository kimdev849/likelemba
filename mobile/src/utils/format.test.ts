import { describe, expect, it } from 'vitest';
import { addDays, formatDate, formatFcfa, frequencyLabel, operatorLabel, todayDateString } from './format';

describe('format', () => {
  it('formate les montants en FCFA', () => {
    expect(formatFcfa(50000)).toBe('50 000 FCFA');
    expect(formatFcfa(0)).toBe('0 FCFA');
    expect(formatFcfa(20300)).toBe('20 300 FCFA');
  });

  it('formate les dates sans décalage de fuseau', () => {
    expect(formatDate('2026-01-12')).toBe('12 janvier 2026');
    expect(formatDate('2026-12-31')).toBe('31 décembre 2026');
    expect(formatDate(null)).toBe('—');
  });

  it('ajoute des jours aux dates AAAA-MM-JJ', () => {
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('donne la date du jour au format AAAA-MM-JJ', () => {
    expect(todayDateString(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(todayDateString(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('traduit les fréquences et opérateurs', () => {
    expect(frequencyLabel('WEEKLY')).toBe('Chaque semaine');
    expect(frequencyLabel('MONTHLY')).toBe('Chaque mois');
    expect(frequencyLabel(null)).toBe('—');
    expect(operatorLabel('MTN_MOMO')).toBe('MTN Mobile Money');
    expect(operatorLabel('AIRTEL_MONEY')).toBe('Airtel Money');
  });
});
