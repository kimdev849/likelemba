/**
 * Money helpers. All amounts are integers in the minimal monetary unit (FCFA).
 * Never use floating point for stored amounts.
 */

export const CURRENCY = 'XAF';

export function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ')} FCFA`;
}

/** Commission in basis points (1 bps = 0.01 %), rounded down to the FCFA. */
export function computeCommission(amount: number, rateBps: number): number {
  if (!Number.isFinite(amount) || amount <= 0 || rateBps <= 0) return 0;
  return Math.floor((amount * rateBps) / 10000);
}

export function assertPositiveInteger(amount: number, field: string): void {
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new Error(`${field} must be a positive integer`);
  }
}
