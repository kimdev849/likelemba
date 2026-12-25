export type Operator = 'MTN_MOMO' | 'AIRTEL_MONEY';
export type Frequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';
export type GroupStatus = 'DRAFT' | 'PENDING' | 'READY' | 'ACTIVE' | 'SUSPENDED' | 'COMPLETED' | 'ARCHIVED';
export type CycleStatus = 'DRAFT' | 'PENDING_VALIDATION' | 'READY' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';
export type TurnStatus = 'UPCOMING' | 'IN_PROGRESS' | 'CONTRIBUTIONS_COMPLETE' | 'PAYOUT_PENDING' | 'PAID' | 'DISPUTED' | 'CANCELLED';
export type ContributionStatus = 'TO_PAY' | 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'LATE' | 'FAILED' | 'CANCELLED';
export type PaymentStatus = 'CREATED' | 'INITIATED' | 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED' | 'REVERSED' | 'REFUND_PENDING' | 'REFUNDED';
export type PayoutStatus = 'CREATED' | 'INITIATED' | 'PENDING' | 'VERIFICATION_REQUIRED' | 'SUCCEEDED' | 'FAILED' | 'EXPIRED';

export type User = {
  id: string;
  phone: string;
  firstName: string | null;
  lastName: string | null;
  phoneVerified: boolean;
  avatarUrl: string | null;
  role: 'MEMBER' | 'ADMIN';
  status: string;
  countryCode: string;
  createdAt: string;
  needsProfile: boolean;
};

export type PaymentMethod = {
  id: string;
  operator: Operator;
  phone: string;
  isDefault: boolean;
  verified: boolean;
  createdAt: string;
};

export type NotificationPreferences = {
  reminders: boolean;
  payments: boolean;
  payouts: boolean;
  invitations: boolean;
  announcements: boolean;
  security: boolean;
};

export type GroupSummary = {
  id: string;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  status: GroupStatus;
  role: 'OWNER' | 'MEMBER';
  membershipId?: string;
  membersCount: number;
  owner?: { id: string; firstName: string | null; lastName: string | null } | null;
  totalHeads?: number;
  amountPerHead?: number | null;
  frequency?: Frequency | null;
  nextDueDate?: string | null;
  myNextDueAmount?: number | null;
  cycleNumber?: number | null;
  createdAt?: string;
};

export type MyNextDue = {
  periodId: string;
  periodNumber: number;
  dueDate: string;
  amountDue: number;
  amountPaid: number;
  headsCount: number;
  contributionIds: string[];
  status: 'TO_PAY' | 'PENDING' | 'PARTIALLY_PAID' | 'PAID' | 'LATE' | 'FAILED';
  pendingPaymentId: string | null;
  pendingPaymentStatus: string | null;
  pendingPaymentTotalDebited: number | null;
};

export type Turn = {
  id: string;
  cycleId: string;
  headId: string;
  turnNumber: number;
  beneficiaryUserId: string;
  beneficiaryFirstName: string | null;
  beneficiaryLastName: string | null;
  headNumber: number;
  headOwnerUserId: string;
  headOwnerFirstName: string | null;
  scheduledDate: string | null;
  status: TurnStatus;
};

export type Cycle = {
  id: string;
  groupId: string;
  cycleNumber: number;
  amountPerHead: number;
  frequency: Frequency;
  startDate: string | null;
  endDate?: string | null;
  lateRule?: string | null;
  currency: string;
  status: CycleStatus;
  totalHeads: number;
  expectedPot?: number;
  progress?: { paidTurns: number; totalTurns: number; percent: number };
};

export type GroupCycleDetail = Cycle & {
  turnsCount: number;
  paidTurns: number;
  nextDueDate: string | null;
  nextTurn: {
    id: string;
    turnNumber: number;
    status: TurnStatus;
    scheduledDate: string | null;
    beneficiaryUserId: string;
    beneficiaryFirstName: string | null;
    beneficiaryLastName: string | null;
  } | null;
  myHeads: number;
  myParticipationStatus: string | null;
  validation: { confirmed: number; total: number };
  myNextDue: MyNextDue | null;
};

export type GroupDetail = {
  group: GroupSummary;
  cycle: GroupCycleDetail | null;
  cycles: Array<Cycle & { progress: { paidTurns: number; totalTurns: number; percent: number } }>;
};

export type CycleDetailResponse = {
  cycle: Cycle;
  turns: Turn[];
  periods: Array<{
    id: string;
    periodNumber: number;
    dueDate: string;
    status: string;
    expectedTotal: number;
    confirmedTotal: number;
    contributorsTotal: number;
    contributorsPaid: number;
  }>;
  participants: Array<{
    groupMemberId: string;
    userId: string;
    firstName: string | null;
    lastName: string | null;
    heads: number;
    status: string;
    respondedAt: string | null;
  }>;
};

export type Head = {
  id: string;
  cycleId: string;
  groupMemberId: string;
  userId: string;
  memberFirstName: string | null;
  memberLastName: string | null;
  headNumber: number;
  status: string;
  turnNumber: number | null;
};

export type GroupMember = {
  id: string;
  userId: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  role: 'OWNER' | 'MEMBER';
  status: string;
  headsCount: number;
  turnNumbers: number[];
  participationStatus: string | null;
  joinedAt: string;
};

export type Contribution = {
  id: string;
  cycleId: string;
  contributionPeriodId: string;
  periodNumber: number;
  headId: string;
  headNumber: number;
  userId: string;
  groupId: string | null;
  groupName: string | null;
  expectedAmount: number;
  confirmedAmount: number;
  remainingAmount: number;
  currency: string;
  status: ContributionStatus;
  dueDate: string;
  paidAt: string | null;
};

export type Payment = {
  id: string;
  type: 'PAYMENT';
  reference: string;
  providerReference: string | null;
  provider: string;
  operator: Operator;
  phoneMasked: string;
  amount: number;
  providerFee: number;
  platformFee: number;
  totalDebited: number;
  currency: string;
  status: PaymentStatus;
  failureReason: string | null;
  groupId: string;
  groupName: string | null;
  createdAt: string;
  updatedAt: string;
  items: Array<{ contributionId: string; amount: number; periodNumber: number; dueDate: string; headNumber: number }>;
  receipt: {
    application: string;
    reference: string;
    providerReference: string | null;
    groupName: string | null;
    amount: number;
    providerFee: number;
    platformFee: number;
    totalDebited: number;
    currency: string;
    status: PaymentStatus;
    date: string;
  };
};

export type Payout = {
  id: string;
  type: 'PAYOUT';
  reference: string;
  providerReference: string | null;
  provider: string;
  operator: Operator | null;
  phoneMasked: string | null;
  paymentMethodId: string | null;
  amount: number;
  providerFee: number;
  currency: string;
  status: PayoutStatus;
  failureReason: string | null;
  groupId: string;
  groupName: string | null;
  turnId: string;
  turnNumber: number | null;
  turnStatus: TurnStatus | null;
  beneficiaryUserId: string;
  createdAt: string;
  updatedAt: string;
  receipt: {
    application: string;
    reference: string;
    providerReference: string | null;
    groupName: string | null;
    turnNumber: number | null;
    amount: number;
    providerFee: number;
    currency: string;
    status: PayoutStatus;
    date: string;
  };
};

export type Quote = {
  amount: number;
  providerFee: number;
  platformFee: number;
  totalDebited: number;
  currency: string;
  headsCount: number;
  groupName: string | null;
  commissionEnabled: boolean;
};

export type TransactionItem = {
  id: string;
  type: 'PAYMENT' | 'PAYOUT';
  reference: string;
  groupName: string | null;
  amount: number;
  totalDebited?: number;
  currency: string;
  operator: Operator | null;
  status: string;
  turnNumber?: number;
  createdAt: string;
};

export type HomeData = {
  summary: {
    activeGroupsCount: number;
    nextContributionsTotal: number;
    nextContributionsCurrency: string;
    nextPayout: {
      groupName: string;
      amount: number;
      netCollected: number;
      scheduledDate: string;
      turnNumber: number;
      totalTurns: number;
      currency: string;
    } | null;
  };
  nextContributions: Array<{
    groupId: string;
    groupName: string;
    cycleId: string;
    periodId: string;
    periodNumber: number;
    dueDate: string;
    headsCount: number;
    amountDue: number;
    amountPaid: number;
    currency: string;
    status: string;
    contributionIds: string[];
    pendingPaymentId: string | null;
    pendingPaymentStatus: string | null;
    pendingPaymentTotalDebited: number | null;
  }>;
  nextPayout: {
    groupId: string;
    groupName: string;
    cycleId: string;
    turnId: string;
    turnNumber: number;
    totalTurns: number;
    scheduledDate: string;
    estimatedPot: number;
    collectedAmount: number;
    currency: string;
    status: TurnStatus;
  } | null;
  recentGroups: GroupSummary[];
  unreadNotifications: number;
};

export type Notification = {
  id: string;
  type: string;
  title: string;
  titleEn?: string | null;
  message: string;
  messageEn?: string | null;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
};

export type Announcement = {
  id: string;
  groupId: string;
  title: string;
  content: string;
  authorFirstName: string | null;
  authorLastName: string | null;
  createdAt: string;
};

export type GroupEvent = {
  id: string;
  groupId: string;
  cycleId: string | null;
  actorFirstName: string | null;
  type: string;
  message: string;
  messageEn?: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};

export type Invitation = {
  id: string;
  groupId: string;
  code: string;
  status: string;
  phone: string | null;
  maxUses: number;
  uses: number;
  shareUrl: string;
  expiresAt: string;
  createdAt: string;
};

export type InvitationPreview = {
  code: string;
  status: string;
  expiresAt: string;
  canAccept: boolean;
  reason: string | null;
  alreadyMember: boolean;
  group: {
    id: string;
    name: string;
    description: string | null;
    status: GroupStatus;
    ownerFirstName: string | null;
    membersCount: number;
  };
  conditions: {
    amountPerHead: number;
    currency: string;
    frequency: Frequency;
    startDate: string | null;
    totalHeads: number;
    lateRule: string | null;
  } | null;
  members: Array<{ firstName: string | null; heads: number }>;
  turnOrder: Array<{ turnNumber: number; beneficiaryFirstName: string | null; beneficiaryLastName: string | null }>;
};

export type Complaint = {
  id: string;
  reference: string;
  userId: string;
  groupId: string | null;
  category: string;
  description: string;
  status: string;
  resolution: string | null;
  createdAt: string;
  updatedAt: string;
};
