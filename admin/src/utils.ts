export function fmtAmount(value: number | null | undefined, currency = 'XAF'): string {
  if (value === null || value === undefined) return '—';
  return `${Number(value).toLocaleString('fr-FR')} ${currency}`;
}

export function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function fullName(firstName?: string | null, lastName?: string | null, fallback = '—'): string {
  const name = [firstName, lastName].filter(Boolean).join(' ');
  return name || fallback;
}

export function fmtJson(value: unknown): string {
  if (value === null || value === undefined) return '—';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export const LABELS: Record<string, string> = {
  // users / groups / cycles
  ACTIVE: 'Actif',
  SUSPENDED: 'Suspendu',
  DELETED: 'Supprimé',
  MEMBER: 'Membre',
  ADMIN: 'Administrateur',
  DRAFT: 'Brouillon',
  PENDING: 'En attente',
  READY: 'Prêt',
  COMPLETED: 'Terminé',
  ARCHIVED: 'Archivé',
  PENDING_VALIDATION: 'À valider',
  CANCELLED: 'Annulé',
  // turns
  UPCOMING: 'À venir',
  IN_PROGRESS: 'En cours',
  CONTRIBUTIONS_COMPLETE: 'Collecte complète',
  PAYOUT_PENDING: 'Versement en cours',
  PAID: 'Payé',
  DISPUTED: 'En litige',
  // payments / payouts
  CREATED: 'Créé',
  INITIATED: 'Initié',
  SUCCEEDED: 'Confirmé',
  FAILED: 'Échoué',
  EXPIRED: 'Expiré',
  REVERSED: 'Annulé',
  REFUND_PENDING: 'Remboursement en cours',
  REFUNDED: 'Remboursé',
  VERIFICATION_REQUIRED: 'Vérification requise',
  // complaints
  NEW: 'Nouvelle',
  WAITING_INFO: 'En attente d’infos',
  RESOLVED: 'Résolue',
  REJECTED: 'Rejetée',
  // operators
  MTN_MOMO: 'MTN MoMo',
  AIRTEL_MONEY: 'Airtel Money',
  // frequencies
  DAILY: 'Quotidien',
  WEEKLY: 'Hebdomadaire',
  BIWEEKLY: 'Bimensuel',
  MONTHLY: 'Mensuel',
  // complaints categories
  PAYMENT_NOT_RECOGNIZED: 'Paiement non reconnu',
  DOUBLE_CHARGE: 'Double débit',
  PAYOUT_NOT_RECEIVED: 'Cagnotte non reçue',
  WRONG_AMOUNT: 'Montant incorrect',
  WRONG_HEAD: 'Tête mal attribuée',
  WRONG_TURN_ORDER: 'Ordre des tours incorrect',
  GROUP_ACCESS: 'Accès au groupe',
  OTHER: 'Autre',
};

export function label(value: string | null | undefined): string {
  if (!value) return '—';
  return LABELS[value] ?? value;
}

export function toneFor(value: string | null | undefined): string {
  switch (value) {
    case 'ACTIVE':
    case 'SUCCEEDED':
    case 'PAID':
    case 'RESOLVED':
    case 'READY':
      return 'ok';
    case 'PENDING':
    case 'INITIATED':
    case 'IN_PROGRESS':
    case 'PENDING_VALIDATION':
    case 'PAYOUT_PENDING':
    case 'VERIFICATION_REQUIRED':
    case 'REFUND_PENDING':
    case 'CREATED':
    case 'WAITING_INFO':
    case 'NEW':
    case 'CONTRIBUTIONS_COMPLETE':
      return 'warn';
    case 'FAILED':
    case 'EXPIRED':
    case 'REVERSED':
    case 'SUSPENDED':
    case 'DISPUTED':
    case 'REJECTED':
      return 'bad';
    default:
      return 'muted';
  }
}
