import { describe, expect, it } from 'vitest';
import { complaintCategoryLabel, contributionStatus, paymentStatus, payoutStatus, toneColors } from './status';

describe('status', () => {
  it('traduit les statuts de paiement sans jamais présenter un paiement en attente comme réussi', () => {
    expect(paymentStatus('PENDING').label).toBe('En attente de confirmation');
    expect(paymentStatus('PENDING').tone).toBe('warning');
    expect(paymentStatus('SUCCEEDED').label).toBe('Confirmé');
    expect(paymentStatus('SUCCEEDED').tone).toBe('success');
    expect(paymentStatus('FAILED').tone).toBe('danger');
    expect(paymentStatus('UNKNOWN')).toEqual({ label: 'UNKNOWN', tone: 'neutral' });
    expect(paymentStatus(null).label).toBe('—');
  });

  it('distingue les statuts de cotisation et de versement', () => {
    expect(contributionStatus('LATE').label).toBe('En retard');
    expect(contributionStatus('PARTIALLY_PAID').tone).toBe('warning');
    expect(contributionStatus('PAID').tone).toBe('success');
    expect(payoutStatus('CREATED').label).toBe('À demander');
    expect(payoutStatus('PENDING').tone).toBe('warning');
    expect(payoutStatus('SUCCEEDED').tone).toBe('success');
  });

  it('associe une couleur à chaque tonalité', () => {
    expect(toneColors('success').fg).toBeTruthy();
    expect(toneColors('danger').bg).toBeTruthy();
    expect(toneColors('neutral').fg).toBeTruthy();
  });

  it('traduit les catégories de réclamation', () => {
    expect(complaintCategoryLabel('PAYMENT_NOT_RECOGNIZED')).toBe('Paiement non reconnu');
    expect(complaintCategoryLabel('OTHER')).toBe('Autre');
  });
});
