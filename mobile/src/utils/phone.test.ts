import { describe, expect, it } from 'vitest';
import { detectOperator, maskPhone, normalizePhone } from './phone';

describe('phone', () => {
  it('normalise avec le Congo par défaut', () => {
    expect(normalizePhone('061234567')).toBe('+242061234567');
    expect(normalizePhone('+242 06 123 45 67')).toBe('+242061234567');
    expect(normalizePhone('242061234567')).toBe('+242061234567');
    expect(() => normalizePhone('abc')).toThrow();
    expect(() => normalizePhone('12')).toThrow();
  });

  it('déduit l’opérateur du préfixe', () => {
    expect(detectOperator('+242041234567')).toBe('AIRTEL_MONEY');
    expect(detectOperator('+242051234567')).toBe('MTN_MOMO');
    expect(detectOperator('+242061234567')).toBe('MTN_MOMO');
    expect(detectOperator('+243061234567')).toBeNull();
  });

  it('masque les numéros', () => {
    expect(maskPhone('+242061234567')).toBe('+2420****567');
    expect(maskPhone('123')).toBe('****');
  });
});
