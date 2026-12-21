import { colors } from '@/theme';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type StatusDisplay = { label: string; tone: StatusTone };

const GROUP_STATUS: Record<string, StatusDisplay> = {
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  PENDING: { label: 'En préparation', tone: 'info' },
  READY: { label: 'Prêt à démarrer', tone: 'warning' },
  ACTIVE: { label: 'Actif', tone: 'success' },
  SUSPENDED: { label: 'Suspendu', tone: 'danger' },
  COMPLETED: { label: 'Terminé', tone: 'info' },
  ARCHIVED: { label: 'Archivé', tone: 'neutral' },
};

const CYCLE_STATUS: Record<string, StatusDisplay> = {
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  PENDING_VALIDATION: { label: 'À valider', tone: 'warning' },
  READY: { label: 'Prêt à démarrer', tone: 'warning' },
  ACTIVE: { label: 'En cours', tone: 'success' },
  COMPLETED: { label: 'Terminé', tone: 'info' },
  CANCELLED: { label: 'Annulé', tone: 'neutral' },
};

const TURN_STATUS: Record<string, StatusDisplay> = {
  UPCOMING: { label: 'À venir', tone: 'neutral' },
  IN_PROGRESS: { label: 'Tour en cours', tone: 'info' },
  CONTRIBUTIONS_COMPLETE: { label: 'Collecte complète', tone: 'warning' },
  PAYOUT_PENDING: { label: 'Versement en cours', tone: 'warning' },
  PAID: { label: 'Versé', tone: 'success' },
  DISPUTED: { label: 'En litige', tone: 'danger' },
  CANCELLED: { label: 'Annulé', tone: 'neutral' },
};

const CONTRIBUTION_STATUS: Record<string, StatusDisplay> = {
  TO_PAY: { label: 'À payer', tone: 'warning' },
  PENDING: { label: 'En attente de confirmation', tone: 'info' },
  PARTIALLY_PAID: { label: 'Partiellement payé', tone: 'warning' },
  PAID: { label: 'Payé', tone: 'success' },
  LATE: { label: 'En retard', tone: 'danger' },
  FAILED: { label: 'Échoué', tone: 'danger' },
  CANCELLED: { label: 'Annulé', tone: 'neutral' },
};

const PAYMENT_STATUS: Record<string, StatusDisplay> = {
  CREATED: { label: 'Créé', tone: 'info' },
  INITIATED: { label: 'Initié', tone: 'info' },
  PENDING: { label: 'En attente de confirmation', tone: 'warning' },
  SUCCEEDED: { label: 'Confirmé', tone: 'success' },
  FAILED: { label: 'Échoué', tone: 'danger' },
  EXPIRED: { label: 'Expiré', tone: 'danger' },
  REVERSED: { label: 'Annulé', tone: 'danger' },
  REFUND_PENDING: { label: 'Remboursement en cours', tone: 'warning' },
  REFUNDED: { label: 'Remboursé', tone: 'info' },
};

const PAYOUT_STATUS: Record<string, StatusDisplay> = {
  CREATED: { label: 'À demander', tone: 'warning' },
  INITIATED: { label: 'Initié', tone: 'info' },
  PENDING: { label: 'En cours de versement', tone: 'warning' },
  VERIFICATION_REQUIRED: { label: 'Vérification requise', tone: 'warning' },
  SUCCEEDED: { label: 'Versé', tone: 'success' },
  FAILED: { label: 'Échoué', tone: 'danger' },
  EXPIRED: { label: 'Expiré', tone: 'danger' },
};

const PARTICIPATION_STATUS: Record<string, StatusDisplay> = {
  PENDING: { label: 'À confirmer', tone: 'warning' },
  CONFIRMED: { label: 'Confirmé', tone: 'success' },
  DECLINED: { label: 'Refusé', tone: 'danger' },
};

const INVITATION_STATUS: Record<string, StatusDisplay> = {
  PENDING: { label: 'Active', tone: 'success' },
  ACCEPTED: { label: 'Utilisée', tone: 'neutral' },
  EXPIRED: { label: 'Expirée', tone: 'danger' },
  REVOKED: { label: 'Révoquée', tone: 'neutral' },
  DECLINED: { label: 'Refusée', tone: 'neutral' },
};

const COMPLAINT_STATUS: Record<string, StatusDisplay> = {
  NEW: { label: 'Nouvelle', tone: 'info' },
  IN_PROGRESS: { label: 'En cours d’examen', tone: 'warning' },
  WAITING_INFO: { label: 'En attente d’informations', tone: 'warning' },
  RESOLVED: { label: 'Résolue', tone: 'success' },
  REJECTED: { label: 'Rejetée', tone: 'neutral' },
};

function lookup(map: Record<string, StatusDisplay>, status: string | null | undefined): StatusDisplay {
  if (!status) return { label: '—', tone: 'neutral' };
  return map[status] ?? { label: status, tone: 'neutral' };
}

export const groupStatus = (s?: string | null) => lookup(GROUP_STATUS, s);
export const cycleStatus = (s?: string | null) => lookup(CYCLE_STATUS, s);
export const turnStatus = (s?: string | null) => lookup(TURN_STATUS, s);
export const contributionStatus = (s?: string | null) => lookup(CONTRIBUTION_STATUS, s);
export const paymentStatus = (s?: string | null) => lookup(PAYMENT_STATUS, s);
export const payoutStatus = (s?: string | null) => lookup(PAYOUT_STATUS, s);
export const participationStatus = (s?: string | null) => lookup(PARTICIPATION_STATUS, s);
export const invitationStatus = (s?: string | null) => lookup(INVITATION_STATUS, s);
export const complaintStatus = (s?: string | null) => lookup(COMPLAINT_STATUS, s);

export function toneColors(tone: StatusTone): { bg: string; fg: string } {
  switch (tone) {
    case 'success':
      return { bg: colors.successLight, fg: colors.success };
    case 'warning':
      return { bg: colors.warningLight, fg: colors.warning };
    case 'danger':
      return { bg: colors.dangerLight, fg: colors.danger };
    case 'info':
      return { bg: colors.infoLight, fg: colors.info };
    default:
      return { bg: colors.border, fg: colors.textSecondary };
  }
}

export const COMPLAINT_CATEGORIES: Array<{ value: string; label: string }> = [
  { value: 'PAYMENT_NOT_RECOGNIZED', label: 'Paiement non reconnu' },
  { value: 'DOUBLE_CHARGE', label: 'Double débit' },
  { value: 'PAYOUT_NOT_RECEIVED', label: 'Cagnotte non reçue' },
  { value: 'WRONG_AMOUNT', label: 'Montant incorrect' },
  { value: 'WRONG_HEAD', label: 'Tête mal attribuée' },
  { value: 'WRONG_TURN_ORDER', label: 'Ordre des tours incorrect' },
  { value: 'GROUP_ACCESS', label: 'Accès au groupe' },
  { value: 'OTHER', label: 'Autre' },
];

export function complaintCategoryLabel(value: string): string {
  return COMPLAINT_CATEGORIES.find((c) => c.value === value)?.label ?? value;
}
