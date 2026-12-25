import { colors } from '@/theme';
import { t, type TranslationKey } from '@/i18n';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export type StatusDisplay = { label: string; tone: StatusTone };

type StatusEntry = { key: TranslationKey; tone: StatusTone };

const GROUP_STATUS: Record<string, StatusEntry> = {
  DRAFT: { key: 'stGroupDRAFT', tone: 'neutral' },
  PENDING: { key: 'stGroupPENDING', tone: 'info' },
  READY: { key: 'stGroupREADY', tone: 'warning' },
  ACTIVE: { key: 'stGroupACTIVE', tone: 'success' },
  SUSPENDED: { key: 'stGroupSUSPENDED', tone: 'danger' },
  COMPLETED: { key: 'stGroupCOMPLETED', tone: 'info' },
  ARCHIVED: { key: 'stGroupARCHIVED', tone: 'neutral' },
};

const CYCLE_STATUS: Record<string, StatusEntry> = {
  DRAFT: { key: 'stCycleDRAFT', tone: 'neutral' },
  PENDING_VALIDATION: { key: 'stCyclePENDING_VALIDATION', tone: 'warning' },
  READY: { key: 'stCycleREADY', tone: 'warning' },
  ACTIVE: { key: 'stCycleACTIVE', tone: 'success' },
  COMPLETED: { key: 'stCycleCOMPLETED', tone: 'info' },
  CANCELLED: { key: 'stCycleCANCELLED', tone: 'neutral' },
};

const TURN_STATUS: Record<string, StatusEntry> = {
  UPCOMING: { key: 'stTurnUPCOMING', tone: 'neutral' },
  IN_PROGRESS: { key: 'stTurnIN_PROGRESS', tone: 'info' },
  CONTRIBUTIONS_COMPLETE: { key: 'stTurnCONTRIBUTIONS_COMPLETE', tone: 'warning' },
  PAYOUT_PENDING: { key: 'stTurnPAYOUT_PENDING', tone: 'warning' },
  PAID: { key: 'stTurnPAID', tone: 'success' },
  DISPUTED: { key: 'stTurnDISPUTED', tone: 'danger' },
  CANCELLED: { key: 'stTurnCANCELLED', tone: 'neutral' },
};

const CONTRIBUTION_STATUS: Record<string, StatusEntry> = {
  TO_PAY: { key: 'stContributionTO_PAY', tone: 'warning' },
  PENDING: { key: 'stContributionPENDING', tone: 'info' },
  PARTIALLY_PAID: { key: 'stContributionPARTIALLY_PAID', tone: 'warning' },
  PAID: { key: 'stContributionPAID', tone: 'success' },
  LATE: { key: 'stContributionLATE', tone: 'danger' },
  FAILED: { key: 'stContributionFAILED', tone: 'danger' },
  CANCELLED: { key: 'stContributionCANCELLED', tone: 'neutral' },
};

const PAYMENT_STATUS: Record<string, StatusEntry> = {
  CREATED: { key: 'stPaymentCREATED', tone: 'info' },
  INITIATED: { key: 'stPaymentINITIATED', tone: 'info' },
  PENDING: { key: 'stPaymentPENDING', tone: 'warning' },
  SUCCEEDED: { key: 'stPaymentSUCCEEDED', tone: 'success' },
  FAILED: { key: 'stPaymentFAILED', tone: 'danger' },
  EXPIRED: { key: 'stPaymentEXPIRED', tone: 'danger' },
  REVERSED: { key: 'stPaymentREVERSED', tone: 'danger' },
  REFUND_PENDING: { key: 'stPaymentREFUND_PENDING', tone: 'warning' },
  REFUNDED: { key: 'stPaymentREFUNDED', tone: 'info' },
};

const PAYOUT_STATUS: Record<string, StatusEntry> = {
  CREATED: { key: 'stPayoutCREATED', tone: 'warning' },
  INITIATED: { key: 'stPayoutINITIATED', tone: 'info' },
  PENDING: { key: 'stPayoutPENDING', tone: 'warning' },
  VERIFICATION_REQUIRED: { key: 'stPayoutVERIFICATION_REQUIRED', tone: 'warning' },
  SUCCEEDED: { key: 'stPayoutSUCCEEDED', tone: 'success' },
  FAILED: { key: 'stPayoutFAILED', tone: 'danger' },
  EXPIRED: { key: 'stPayoutEXPIRED', tone: 'danger' },
};

const PARTICIPATION_STATUS: Record<string, StatusEntry> = {
  PENDING: { key: 'stParticipationPENDING', tone: 'warning' },
  CONFIRMED: { key: 'stParticipationCONFIRMED', tone: 'success' },
  DECLINED: { key: 'stParticipationDECLINED', tone: 'danger' },
};

const INVITATION_STATUS: Record<string, StatusEntry> = {
  PENDING: { key: 'stInvitationPENDING', tone: 'success' },
  ACCEPTED: { key: 'stInvitationACCEPTED', tone: 'neutral' },
  EXPIRED: { key: 'stInvitationEXPIRED', tone: 'danger' },
  REVOKED: { key: 'stInvitationREVOKED', tone: 'neutral' },
  DECLINED: { key: 'stInvitationDECLINED', tone: 'neutral' },
};

const COMPLAINT_STATUS: Record<string, StatusEntry> = {
  NEW: { key: 'stComplaintNEW', tone: 'info' },
  IN_PROGRESS: { key: 'stComplaintIN_PROGRESS', tone: 'warning' },
  WAITING_INFO: { key: 'stComplaintWAITING_INFO', tone: 'warning' },
  RESOLVED: { key: 'stComplaintRESOLVED', tone: 'success' },
  REJECTED: { key: 'stComplaintREJECTED', tone: 'neutral' },
};

function lookup(map: Record<string, StatusEntry>, status: string | null | undefined): StatusDisplay {
  if (!status) return { label: '—', tone: 'neutral' };
  const entry = map[status];
  return entry ? { label: t(entry.key), tone: entry.tone } : { label: status, tone: 'neutral' };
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

export const COMPLAINT_CATEGORIES: Array<{ value: string; labelKey: TranslationKey }> = [
  { value: 'PAYMENT_NOT_RECOGNIZED', labelKey: 'catPAYMENT_NOT_RECOGNIZED' },
  { value: 'DOUBLE_CHARGE', labelKey: 'catDOUBLE_CHARGE' },
  { value: 'PAYOUT_NOT_RECEIVED', labelKey: 'catPAYOUT_NOT_RECEIVED' },
  { value: 'WRONG_AMOUNT', labelKey: 'catWRONG_AMOUNT' },
  { value: 'WRONG_HEAD', labelKey: 'catWRONG_HEAD' },
  { value: 'WRONG_TURN_ORDER', labelKey: 'catWRONG_TURN_ORDER' },
  { value: 'GROUP_ACCESS', labelKey: 'catGROUP_ACCESS' },
  { value: 'OTHER', labelKey: 'catOTHER' },
];

export function complaintCategoryLabel(value: string): string {
  const entry = COMPLAINT_CATEGORIES.find((c) => c.value === value);
  return entry ? t(entry.labelKey) : value;
}
