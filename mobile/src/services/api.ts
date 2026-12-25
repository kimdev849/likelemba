import { apiRequest, type RequestOptions } from './http';
import type {
  Announcement,
  Complaint,
  Contribution,
  CycleDetailResponse,
  Frequency,
  GroupDetail,
  GroupEvent,
  GroupMember,
  GroupSummary,
  Head,
  HomeData,
  Invitation,
  InvitationPreview,
  Notification,
  NotificationPreferences,
  Operator,
  Payment,
  PaymentMethod,
  Payout,
  Quote,
  TransactionItem,
  Turn,
  User,
} from '@/types/api';

type Paginated<T> = T & { meta?: { page: number; limit: number; total: number; totalPages: number } };

async function call<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const res = await apiRequest<{ data: T }>(path, options);
  return res.data;
}

// --- Auth ---
export type VerifyOtpResult = {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
  user: User;
  isNewUser: boolean;
  needsProfile: boolean;
};

export type AuthIntent = 'LOGIN' | 'SIGNUP';

export type SignupVerifyPayload = {
  intent: 'SIGNUP';
  firstName: string;
  lastName: string;
  password: string;
};

export const authApi = {
  // Signup only: sends (or simulates) the OTP code.
  sendOtp: (phone: string, intent: 'SIGNUP', password: string) =>
    call<{ phone: string; expiresInSeconds: number; message: string; devCode?: string }>('/auth/send-otp', {
      method: 'POST',
      body: { phone, intent, password },
      auth: false,
    }),
  verifyOtp: (phone: string, code: string, payload: SignupVerifyPayload) =>
    call<VerifyOtpResult>('/auth/verify-otp', { method: 'POST', body: { phone, code, ...payload }, auth: false }),
  // Login without SMS: phone + password.
  login: (phone: string, password: string) =>
    call<VerifyOtpResult>('/auth/login', { method: 'POST', body: { phone, password }, auth: false }),
  refresh: (refreshToken: string) =>
    call<{ accessToken: string; refreshToken: string }>('/auth/refresh', {
      method: 'POST',
      body: { refreshToken },
      auth: false,
    }),
  logout: (refreshToken: string) =>
    call<{ ok: true }>('/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }),
  me: () => call<{ user: User }>('/auth/me'),
};

// --- Users & settings ---
export type PaymentMethodCreated = {
  paymentMethod: PaymentMethod;
  verificationRequired: boolean;
  devCode?: string;
};

export const usersApi = {
  me: () => call<{ user: User }>('/users/me'),
  updateMe: (body: { firstName?: string; lastName?: string; avatarUrl?: string | null }) =>
    call<{ user: User }>('/users/me', { method: 'PATCH', body }),
  requestPhoneChange: (newPhone: string) =>
    call<{ phone: string; expiresInSeconds: number; devCode?: string }>('/users/me/phone/request', {
      method: 'POST',
      body: { newPhone },
    }),
  confirmPhoneChange: (newPhone: string, code: string) =>
    call<{ user: User }>('/users/me/phone/confirm', { method: 'POST', body: { newPhone, code } }),
  notificationPreferences: () => call<{ preferences: NotificationPreferences }>('/users/me/notification-preferences'),
  updateNotificationPreferences: (body: Partial<NotificationPreferences>) =>
    call<{ preferences: NotificationPreferences }>('/users/me/notification-preferences', { method: 'PATCH', body }),
  paymentMethods: () => call<{ paymentMethods: PaymentMethod[] }>('/users/me/payment-methods'),
  createPaymentMethod: (operator: Operator, phone: string) =>
    call<PaymentMethodCreated>('/users/me/payment-methods', { method: 'POST', body: { operator, phone } }),
  verifyPaymentMethod: (methodId: string, code: string) =>
    call<{ paymentMethod: PaymentMethod }>(`/users/me/payment-methods/${methodId}/verify`, {
      method: 'POST',
      body: { code },
    }),
  updatePaymentMethod: (methodId: string, body: { phone?: string; operator?: Operator; isDefault?: boolean }) =>
    call<PaymentMethodCreated>(`/users/me/payment-methods/${methodId}`, { method: 'PATCH', body }),
  deletePaymentMethod: (methodId: string) =>
    call<{ ok: true }>(`/users/me/payment-methods/${methodId}`, { method: 'DELETE' }),
};

// --- Groups ---
export type GroupConditionsInput = {
  contributionAmountPerHead?: number;
  frequency?: Frequency;
  startDate?: string;
  lateRule?: string | null;
};

export const groupsApi = {
  list: (filter?: 'active' | 'pending' | 'completed') =>
    call<Paginated<{ groups: GroupSummary[] }>>('/groups', { query: { filter, limit: 100 } }),
  create: (body: { name: string; description?: string; imageUrl?: string }) =>
    call<GroupDetail>('/groups', { method: 'POST', body }),
  detail: (groupId: string) => call<GroupDetail>(`/groups/${groupId}`),
  update: (groupId: string, body: GroupConditionsInput & { name?: string; description?: string | null }) =>
    call<GroupDetail>(`/groups/${groupId}`, { method: 'PATCH', body }),
  members: (groupId: string) => call<{ members: GroupMember[] }>(`/groups/${groupId}/members`),
  history: (groupId: string) =>
    call<Paginated<{ events: GroupEvent[] }>>(`/groups/${groupId}/history`, { query: { limit: 100 } }),
  leave: (groupId: string) => call<{ ok: true }>(`/groups/${groupId}/leave`, { method: 'POST', body: {} }),
  transferOwnership: (groupId: string, userId: string) =>
    call<GroupDetail>(`/groups/${groupId}/transfer-ownership`, { method: 'POST', body: { userId } }),
  createNextCycle: (
    groupId: string,
    body: GroupConditionsInput & { contributionAmountPerHead?: number; frequency?: Frequency },
  ) => call<{ cycle: GroupDetail['cycles'][number] }>(`/groups/${groupId}/cycles`, { method: 'POST', body }),
  /* heads */
  heads: (groupId: string, cycleId?: string) =>
    call<{ heads: Head[]; totalHeads: number; cycleId: string | null }>(`/groups/${groupId}/heads`, {
      query: { cycleId },
    }),
  addHeads: (groupId: string, body: { groupMemberId?: string; count?: number }) =>
    call<{ cycleId: string; totalHeads: number; heads: Head[] }>(`/groups/${groupId}/heads`, { method: 'POST', body }),
  deleteHead: (headId: string) =>
    call<{ ok: true; cycleId: string; totalHeads: number }>(`/heads/${headId}`, { method: 'DELETE' }),
  /* invitations */
  createInvitation: (groupId: string, body: { maxUses?: number; expiresInHours?: number; phone?: string }) =>
    call<{ invitation: Invitation }>(`/groups/${groupId}/invitations`, { method: 'POST', body }),
  invitations: (groupId: string) => call<{ invitations: Invitation[] }>(`/groups/${groupId}/invitations`),
  revokeInvitation: (groupId: string, invitationId: string) =>
    call<{ ok: true }>(`/groups/${groupId}/invitations/${invitationId}`, { method: 'DELETE' }),
  previewInvitation: (code: string) => call<{ invitation: InvitationPreview }>(`/invitations/${code}`),
  acceptInvitation: (code: string, headCount = 1) =>
    call<{ group: { id: string; name: string }; headsAdded: number; cycleId: string | null }>(
      `/invitations/${code}/accept`,
      { method: 'POST', body: { headCount } },
    ),
  declineInvitation: (code: string) => call<{ ok: true }>(`/invitations/${code}/decline`, { method: 'POST', body: {} }),
  /* announcements */
  announcements: (groupId: string) =>
    call<Paginated<{ announcements: Announcement[] }>>(`/groups/${groupId}/announcements`, { query: { limit: 50 } }),
  createAnnouncement: (groupId: string, body: { title: string; content: string }) =>
    call<{ announcement: Announcement }>(`/groups/${groupId}/announcements`, { method: 'POST', body }),
};

// --- Cycles & turns ---
export const cyclesApi = {
  detail: (cycleId: string) => call<CycleDetailResponse>(`/cycles/${cycleId}`),
  turns: (cycleId: string) => call<{ turns: Turn[] }>(`/cycles/${cycleId}/turns`),
  contributions: (
    cycleId: string,
    query: { periodNumber?: number; userId?: string; status?: string; page?: number; limit?: number } = {},
  ) => call<Paginated<{ contributions: Contribution[] }>>(`/cycles/${cycleId}/contributions`, { query }),
  setTurnOrder: (cycleId: string, body: { mode: 'MANUAL' | 'RANDOM'; headIds?: string[] }) =>
    call<{ turns: Turn[] }>(`/cycles/${cycleId}/turn-order`, { method: 'POST', body }),
  validate: (cycleId: string) =>
    call<{ action: 'PROPOSED' | 'CONFIRMED'; cycle: GroupDetail['cycles'][number] }>(`/cycles/${cycleId}/validate`, {
      method: 'POST',
      body: {},
    }),
  start: (cycleId: string) =>
    call<{ cycle: GroupDetail['cycles'][number]; turns: Turn[] }>(`/cycles/${cycleId}/start`, { method: 'POST', body: {} }),
  complete: (cycleId: string) =>
    call<{ cycle: GroupDetail['cycles'][number] }>(`/cycles/${cycleId}/complete`, { method: 'POST', body: {} }),
  myContributions: (query: { unpaidOnly?: 'true' | 'false'; limit?: number } = {}) =>
    call<Paginated<{ contributions: Contribution[] }>>('/contributions/me', { query }),
};

// --- Payments & payouts ---
export const paymentsApi = {
  quote: (contributionIds: string[], operator: Operator) =>
    call<{ quote: Quote }>('/payments/quote', { method: 'POST', body: { contributionIds, operator } }),
  initiate: (body: { contributionIds: string[]; operator: Operator; phone?: string; methodId?: string; idempotencyKey?: string }) =>
    call<{ payment: Payment; replayed: boolean }>('/payments/initiate', { method: 'POST', body }),
  list: (filter: 'all' | 'contributions' | 'payouts' | 'pending' | 'failed' = 'all', page = 1) =>
    call<Paginated<{ transactions: TransactionItem[] }>>('/payments', { query: { filter, page, limit: 50 } }),
  detail: (paymentId: string) => call<{ payment: Payment }>(`/payments/${paymentId}`),
  verify: (paymentId: string) => call<{ payment: Payment; checked: boolean }>(`/payments/${paymentId}/verify`, { method: 'POST', body: {} }),
  payoutDetail: (payoutId: string) => call<{ payout: Payout }>(`/payouts/${payoutId}`),
  initiatePayout: (payoutId: string, body: { paymentMethodId?: string } = {}) =>
    call<{ payout: Payout }>(`/payouts/${payoutId}/initiate`, { method: 'POST', body }),
  verifyPayout: (payoutId: string) => call<{ payout: Payout; checked: boolean }>(`/payouts/${payoutId}/verify`, { method: 'POST', body: {} }),
};

// --- Home, notifications, support ---
export const homeApi = {
  get: () => call<HomeData>('/me/home'),
};

export const notificationsApi = {
  list: (page = 1) =>
    call<Paginated<{ notifications: Notification[]; unreadCount: number }>>('/notifications', { query: { page, limit: 50 } }),
  markRead: (notificationId: string) => call<{ ok: true }>(`/notifications/${notificationId}/read`, { method: 'PATCH', body: {} }),
  markAllRead: () => call<{ ok: true }>('/notifications/read-all', { method: 'POST', body: {} }),
  registerDevice: (expoToken: string, platform?: 'ios' | 'android') =>
    call<{ ok: true }>('/notifications/devices', { method: 'POST', body: { expoToken, platform } }),
};

export const complaintsApi = {
  list: (page = 1) => call<Paginated<{ complaints: Complaint[] }>>('/complaints', { query: { page, limit: 50 } }),
  create: (body: { category: string; description: string; groupId?: string }) =>
    call<{ complaint: Complaint }>('/complaints', { method: 'POST', body }),
};
