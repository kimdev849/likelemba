import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  authApi,
  complaintsApi,
  cyclesApi,
  groupsApi,
  homeApi,
  notificationsApi,
  paymentsApi,
  usersApi,
  type GroupConditionsInput,
} from './api';
import type { Frequency, Operator, PaymentMethod, User } from '@/types/api';
import { useAuth } from '@/store/auth';
import { queryClient } from './query-client';

export const queryKeys = {
  home: ['home'] as const,
  groups: (filter?: string) => ['groups', filter ?? 'all'] as const,
  group: (groupId: string) => ['group', groupId] as const,
  members: (groupId: string) => ['group', groupId, 'members'] as const,
  history: (groupId: string) => ['group', groupId, 'history'] as const,
  heads: (groupId: string, cycleId?: string) => ['group', groupId, 'heads', cycleId ?? 'live'] as const,
  invitations: (groupId: string) => ['group', groupId, 'invitations'] as const,
  announcements: (groupId: string) => ['group', groupId, 'announcements'] as const,
  cycle: (cycleId: string) => ['cycle', cycleId] as const,
  contributions: (cycleId: string, query: Record<string, unknown>) => ['cycle', cycleId, 'contributions', query] as const,
  payment: (paymentId: string) => ['payment', paymentId] as const,
  payout: (payoutId: string) => ['payout', payoutId] as const,
  transactions: (filter: string) => ['transactions', filter] as const,
  notifications: ['notifications'] as const,
  preferences: ['notification-preferences'] as const,
  paymentMethods: ['payment-methods'] as const,
  complaints: ['complaints'] as const,
  invitationPreview: (code: string) => ['invitation', code] as const,
};

function useSessionReady() {
  const status = useAuth((s) => s.status);
  return status === 'authenticated';
}

export function useHome() {
  const ready = useSessionReady();
  return useQuery({ queryKey: queryKeys.home, queryFn: () => homeApi.get(), enabled: ready });
}

export function useGroups(filter?: 'active' | 'pending' | 'completed') {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.groups(filter),
    queryFn: () => groupsApi.list(filter),
    enabled: ready,
    placeholderData: keepPreviousData,
  });
}

export function useGroup(groupId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.group(groupId ?? ''),
    queryFn: () => groupsApi.detail(groupId as string),
    enabled: Boolean(groupId),
  });
}

export function useGroupMembers(groupId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.members(groupId ?? ''),
    queryFn: () => groupsApi.members(groupId as string),
    enabled: Boolean(groupId),
  });
}

export function useGroupHistory(groupId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.history(groupId ?? ''),
    queryFn: () => groupsApi.history(groupId as string),
    enabled: Boolean(groupId),
  });
}

export function useGroupHeads(groupId: string | undefined, cycleId?: string) {
  return useQuery({
    queryKey: queryKeys.heads(groupId ?? '', cycleId),
    queryFn: () => groupsApi.heads(groupId as string, cycleId),
    enabled: Boolean(groupId),
  });
}

export function useInvitations(groupId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.invitations(groupId ?? ''),
    queryFn: () => groupsApi.invitations(groupId as string),
    enabled: Boolean(groupId),
  });
}

export function useAnnouncements(groupId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.announcements(groupId ?? ''),
    queryFn: () => groupsApi.announcements(groupId as string),
    enabled: Boolean(groupId),
  });
}

export function useCycle(cycleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.cycle(cycleId ?? ''),
    queryFn: () => cyclesApi.detail(cycleId as string),
    enabled: Boolean(cycleId),
  });
}

export function usePeriodContributions(cycleId: string | undefined, query: { periodNumber?: number; userId?: string } = {}) {
  return useQuery({
    queryKey: queryKeys.contributions(cycleId ?? '', query),
    queryFn: () => cyclesApi.contributions(cycleId as string, { ...query, limit: 100 }),
    enabled: Boolean(cycleId),
  });
}

export function invalidateGroup(qc: ReturnType<typeof useQueryClient>, groupId?: string) {
  qc.invalidateQueries({ queryKey: ['groups'] });
  qc.invalidateQueries({ queryKey: queryKeys.home });
  if (groupId) qc.invalidateQueries({ queryKey: queryKeys.group(groupId) });
}

// --- Mutations ---
export function useUpdateProfile() {
  const setUser = useAuth((s) => s.setUser);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { firstName?: string; lastName?: string }) => usersApi.updateMe(body),
    onSuccess: (data: { user: User }) => {
      setUser(data.user);
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useCreateGroup() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; description?: string }) => groupsApi.create(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['groups'] }),
  });
}

export function useUpdateGroup(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GroupConditionsInput & { name?: string; description?: string | null }) =>
      groupsApi.update(groupId, body),
    onSuccess: () => {
      invalidateGroup(qc, groupId);
    },
  });
}

export function useAddHeads(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { groupMemberId?: string; count?: number }) => groupsApi.addHeads(groupId, body),
    onSuccess: () => {
      invalidateGroup(qc, groupId);
      qc.invalidateQueries({ queryKey: queryKeys.heads(groupId) });
    },
  });
}

export function useDeleteHead(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (headId: string) => groupsApi.deleteHead(headId),
    onSuccess: () => {
      invalidateGroup(qc, groupId);
      qc.invalidateQueries({ queryKey: queryKeys.heads(groupId) });
    },
  });
}

export function useSetTurnOrder(groupId: string, cycleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { mode: 'MANUAL' | 'RANDOM'; headIds?: string[] }) => cyclesApi.setTurnOrder(cycleId, body),
    onSuccess: () => {
      invalidateGroup(qc, groupId);
      qc.invalidateQueries({ queryKey: queryKeys.heads(groupId) });
    },
  });
}

export function useValidateCycle(groupId: string, cycleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => cyclesApi.validate(cycleId),
    onSuccess: () => invalidateGroup(qc, groupId),
  });
}

export function useStartCycle(groupId: string, cycleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => cyclesApi.start(cycleId),
    onSuccess: () => {
      invalidateGroup(qc, groupId);
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useCompleteCycle(groupId: string, cycleId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => cyclesApi.complete(cycleId),
    onSuccess: () => invalidateGroup(qc, groupId),
  });
}

export function useCreateNextCycle(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: GroupConditionsInput & { frequency?: Frequency }) => groupsApi.createNextCycle(groupId, body),
    onSuccess: () => invalidateGroup(qc, groupId),
  });
}

export function useInvite(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { maxUses?: number; expiresInHours?: number }) => groupsApi.createInvitation(groupId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.invitations(groupId) }),
  });
}

export function useRevokeInvitation(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) => groupsApi.revokeInvitation(groupId, invitationId),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.invitations(groupId) }),
  });
}

export function useAcceptInvitation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { code: string; headCount: number }) => groupsApi.acceptInvitation(input.code, input.headCount),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useCreateAnnouncement(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { title: string; content: string }) => groupsApi.createAnnouncement(groupId, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.announcements(groupId) });
      invalidateGroup(qc, groupId);
    },
  });
}

export function useLeaveGroup(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => groupsApi.leave(groupId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['groups'] }),
  });
}

export function useTransferOwnership(groupId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => groupsApi.transferOwnership(groupId, userId),
    onSuccess: () => invalidateGroup(qc, groupId),
  });
}

export function usePaymentMethods() {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.paymentMethods,
    queryFn: () => usersApi.paymentMethods(),
    enabled: ready,
  });
}

export function useCreatePaymentMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { operator: Operator; phone: string }) => usersApi.createPaymentMethod(input.operator, input.phone),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.paymentMethods }),
  });
}

export function useVerifyPaymentMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { methodId: string; code: string }) => usersApi.verifyPaymentMethod(input.methodId, input.code),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.paymentMethods }),
  });
}

export function useUpdatePaymentMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { methodId: string; phone?: string; operator?: Operator; isDefault?: boolean }) =>
      usersApi.updatePaymentMethod(input.methodId, { phone: input.phone, operator: input.operator, isDefault: input.isDefault }),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.paymentMethods }),
  });
}

export function useDeletePaymentMethod() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (methodId: string) => usersApi.deletePaymentMethod(methodId),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.paymentMethods }),
  });
}

export function useQuote(contributionIds: string[], operator: Operator, enabled = true) {
  return useQuery({
    queryKey: ['quote', contributionIds.join(','), operator],
    queryFn: () => paymentsApi.quote(contributionIds, operator),
    enabled: enabled && contributionIds.length > 0,
  });
}

export function useInitiatePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { contributionIds: string[]; operator: Operator; phone?: string; methodId?: string }) =>
      paymentsApi.initiate(body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: queryKeys.home });
      qc.invalidateQueries({ queryKey: ['transactions'] });
    },
  });
}

export function usePayment(paymentId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.payment(paymentId ?? ''),
    queryFn: () => paymentsApi.detail(paymentId as string),
    enabled: Boolean(paymentId),
    // While pending, keep checking the provider until a final status arrives.
    refetchInterval: (query) => {
      const status = query.state.data?.payment?.status;
      return status && ['CREATED', 'INITIATED', 'PENDING'].includes(status) ? 8000 : false;
    },
  });
}

export function useVerifyPayment(paymentId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => paymentsApi.verify(paymentId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.payment(paymentId) });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: queryKeys.home });
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}

export function usePayout(payoutId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.payout(payoutId ?? ''),
    queryFn: () => paymentsApi.payoutDetail(payoutId as string),
    enabled: Boolean(payoutId),
    refetchInterval: (query) => {
      const status = query.state.data?.payout?.status;
      return status && ['CREATED', 'INITIATED', 'PENDING'].includes(status) ? 8000 : false;
    },
  });
}

export function useInitiatePayout(payoutId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (paymentMethodId?: string) => paymentsApi.initiatePayout(payoutId, paymentMethodId ? { paymentMethodId } : {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.payout(payoutId) });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: queryKeys.home });
      qc.invalidateQueries({ queryKey: ['groups'] });
    },
  });
}

export function useVerifyPayout(payoutId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => paymentsApi.verifyPayout(payoutId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.payout(payoutId) });
      qc.invalidateQueries({ queryKey: ['transactions'] });
      qc.invalidateQueries({ queryKey: ['groups'] });
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useTransactions(filter: 'all' | 'contributions' | 'payouts' | 'pending' | 'failed') {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.transactions(filter),
    queryFn: () => paymentsApi.list(filter),
    enabled: ready,
    placeholderData: keepPreviousData,
  });
}

export function useNotifications() {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.notifications,
    queryFn: () => notificationsApi.list(),
    enabled: ready,
    refetchInterval: 60000,
  });
}

export function useMarkNotificationRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => notificationsApi.markRead(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => notificationsApi.markAllRead(),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: queryKeys.notifications });
      qc.invalidateQueries({ queryKey: queryKeys.home });
    },
  });
}

export function useNotificationPreferences() {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.preferences,
    queryFn: () => usersApi.notificationPreferences(),
    enabled: ready,
  });
}

export function useUpdateNotificationPreferences() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, boolean>) => usersApi.updateNotificationPreferences(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.preferences }),
  });
}

export function useComplaints() {
  const ready = useSessionReady();
  return useQuery({ queryKey: queryKeys.complaints, queryFn: () => complaintsApi.list(), enabled: ready });
}

export function useCreateComplaint() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { category: string; description: string; groupId?: string }) => complaintsApi.create(body),
    onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.complaints }),
  });
}

export function useInvitationPreview(code: string | undefined) {
  const ready = useSessionReady();
  return useQuery({
    queryKey: queryKeys.invitationPreview(code ?? ''),
    queryFn: () => groupsApi.previewInvitation(code as string),
    enabled: Boolean(code) && ready,
  });
}

/**
 * Load the main tab data once after sign-in. Calls made while a prefetch is
 * pending are deduplicated by React Query, so no request is sent twice.
 */
export function prefetchMainTabs() {
  void queryClient.prefetchQuery({ queryKey: queryKeys.home, queryFn: () => homeApi.get() });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.groups(undefined),
    queryFn: () => groupsApi.list(undefined),
  });
  void queryClient.prefetchQuery({
    queryKey: queryKeys.transactions('all'),
    queryFn: () => paymentsApi.list('all'),
  });
}

export { authApi };
export type { PaymentMethod };
