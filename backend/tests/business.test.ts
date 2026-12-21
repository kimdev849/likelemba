import { describe, expect, it } from 'vitest';
import { computeCommission, formatFcfa } from '../src/shared/money';
import { detectOperator, maskPhone, normalizePhone } from '../src/shared/phone';
import { periodDate, periodDates } from '../src/shared/schedule';
import { derivePeriodStatus } from '../src/modules/groups/service';

describe('Règles métier pures', () => {
  it('calcule les dates d’échéance pour chaque fréquence', () => {
    expect(periodDates('2026-03-01', 'DAILY', 3)).toEqual(['2026-03-01', '2026-03-02', '2026-03-03']);
    expect(periodDates('2026-03-01', 'WEEKLY', 3)).toEqual(['2026-03-01', '2026-03-08', '2026-03-15']);
    expect(periodDates('2026-03-01', 'BIWEEKLY', 3)).toEqual(['2026-03-01', '2026-03-15', '2026-03-29']);
    expect(periodDates('2027-01-31', 'MONTHLY', 3)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(periodDate('2028-01-31', 1, 'MONTHLY')).toBe('2028-02-29');
    expect(periodDate('2027-12-31', 2, 'MONTHLY')).toBe('2028-02-29');
  });

  it('ne prélève aucune commission par défaut et arrondit vers le bas', () => {
    expect(computeCommission(20000, 100)).toBe(200);
    expect(computeCommission(10000, 150)).toBe(150);
    expect(computeCommission(333, 100)).toBe(3);
    expect(computeCommission(20000, 0)).toBe(0);
    expect(computeCommission(-100, 100)).toBe(0);
  });

  it('formate les montants en FCFA entiers', () => {
    expect(formatFcfa(50000)).toBe('50 000 FCFA');
    expect(formatFcfa(0)).toBe('0 FCFA');
    expect(formatFcfa(1250000)).toBe('1 250 000 FCFA');
  });

  it('normalise les numéros avec le Congo par défaut et masque les numéros', () => {
    expect(normalizePhone('061234567')).toBe('+242061234567');
    expect(normalizePhone('+242 06 123 45 67')).toBe('+242061234567');
    expect(normalizePhone('242061234567')).toBe('+242061234567');
    expect(() => normalizePhone('abc')).toThrow();
    expect(maskPhone('+242061234567')).toBe('+2420****567');
  });

  it('déduit l’opérateur Mobile Money du préfixe congolais', () => {
    expect(detectOperator('+242041234567')).toBe('AIRTEL_MONEY');
    expect(detectOperator('+242051234567')).toBe('MTN_MOMO');
    expect(detectOperator('+242061234567')).toBe('MTN_MOMO');
    expect(detectOperator('+243061234567')).toBeNull();
    expect(detectOperator('+242071234567')).toBeNull();
  });

  it('dérive le statut d’une échéance sans inventer de pénalité', () => {
    const item = (status: string, confirmed = 0) => ({
      expected_amount: 10000,
      confirmed_amount: confirmed,
      status,
      due_date: '2026-06-01',
    });
    const earlier = '2026-01-01';
    const later = '2026-12-31';

    expect(derivePeriodStatus([item('TO_PAY')], null, later).status).toBe('LATE');
    expect(derivePeriodStatus([item('TO_PAY')], null, earlier).status).toBe('TO_PAY');
    expect(derivePeriodStatus([item('PENDING')], null, later).status).toBe('LATE');
    expect(derivePeriodStatus([item('TO_PAY')], 'pay-1', later).status).toBe('PENDING');
    const partial = derivePeriodStatus([item('PARTIALLY_PAID', 4000), item('PAID', 10000)], null, earlier);
    expect(partial.status).toBe('PARTIALLY_PAID');
    expect(partial.amountDue).toBe(6000);
    expect(partial.amountPaid).toBe(14000);
    expect(derivePeriodStatus([item('PAID', 10000)], null, earlier).status).toBe('PAID');
  });

  it('plafonne le cumul des montants dus à zéro', () => {
    const due = derivePeriodStatus(
      [
        { expected_amount: 10000, confirmed_amount: 15000, status: 'PAID', due_date: '2026-06-01' },
        { expected_amount: 10000, confirmed_amount: 0, status: 'TO_PAY', due_date: '2026-06-01' },
      ],
      null,
      '2026-12-31',
    );
    expect(due.amountDue).toBe(10000);
  });
});
