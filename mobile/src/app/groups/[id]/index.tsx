import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  ErrorState,
  InfoBanner,
  KeyValue,
  ListCard,
  LoadingState,
  MenuRow,
  ProgressBar,
  SectionTitle,
} from '@/components/ui';
import {
  useCompleteCycle,
  useCreateNextCycle,
  useGroup,
  useLeaveGroup,
  useStartCycle,
  useUpdateGroup,
  useValidateCycle,
} from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, frequencyLabel, initiatorName } from '@/utils/format';
import { contributionStatus, cycleStatus, groupStatus, participationStatus, turnStatus } from '@/utils/status';
import { useT } from '@/i18n';

export default function GroupDetailScreen() {
  const t = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'start' | 'complete' | 'newCycle' | 'leave' | null>(null);

  const detail = groupQuery.data;
  const cycle = detail?.cycle ?? null;
  const isOwner = detail?.group.role === 'OWNER';
  const myNextDue = cycle?.myNextDue ?? null;
  const pending = cycle?.status === 'DRAFT' || cycle?.status === 'PENDING_VALIDATION';

  const validateCycle = useValidateCycle(groupId, cycle?.id ?? '');
  const startCycle = useStartCycle(groupId, cycle?.id ?? '');
  const completeCycle = useCompleteCycle(groupId, cycle?.id ?? '');
  const createNext = useCreateNextCycle(groupId);
  const leaveGroup = useLeaveGroup(groupId);
  const updateGroup = useUpdateGroup(groupId);

  if (groupQuery.isLoading && !detail) {
    return (
      <Screen scroll={false} header={<Header title={t('groupFallback')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (groupQuery.isError && !detail) {
    return (
      <Screen scroll={false} header={<Header title={t('groupFallback')} back />}>
        <ErrorState message={errorMessage(groupQuery.error)} onRetry={() => groupQuery.refetch()} />
      </Screen>
    );
  }
  if (!detail) return null;

  const run = async (fn: () => Promise<unknown>, onDone?: () => void) => {
    setError(null);
    try {
      await fn();
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onValidate = () => run(() => validateCycle.mutateAsync());
  const onStart = () => setConfirmAction('start');
  const onComplete = () => setConfirmAction('complete');
  const onNewCycle = () => setConfirmAction('newCycle');
  const onLeave = () => setConfirmAction('leave');

  const handleConfirm = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === 'start') await run(() => startCycle.mutateAsync());
    else if (action === 'complete') await run(() => completeCycle.mutateAsync());
    else if (action === 'newCycle') {
      await run(() => createNext.mutateAsync({}), () => router.push(`/groups/${groupId}/conditions`));
    } else if (action === 'leave') {
      await run(() => leaveGroup.mutateAsync(), () => router.replace('/(tabs)/groups'));
    }
  };

  const dialogConfig =
    confirmAction === 'start'
      ? {
          title: t('groupDlgStartTitle'),
          message: t('groupDlgStartMsg'),
          confirmLabel: t('groupDlgStartBtn'),
          destructive: false,
        }
      : confirmAction === 'complete'
        ? {
            title: t('groupDlgCompleteTitle'),
            message: t('groupDlgCompleteMsg'),
            confirmLabel: t('groupDlgCompleteBtn'),
            destructive: false,
          }
        : confirmAction === 'newCycle'
          ? {
              title: t('groupDlgNewTitle'),
              message: t('groupDlgNewMsg'),
              confirmLabel: t('groupDlgNewBtn'),
              destructive: false,
            }
          : confirmAction === 'leave'
            ? {
                title: t('groupDlgLeaveTitle'),
                message: t('groupDlgLeaveMsg'),
                confirmLabel: t('groupDlgLeaveBtn'),
                destructive: true,
              }
            : null;

  const busy =
    validateCycle.isPending ||
    startCycle.isPending ||
    completeCycle.isPending ||
    createNext.isPending ||
    leaveGroup.isPending ||
    updateGroup.isPending;
  const allTurnsPaid = cycle?.status === 'ACTIVE' && cycle.turnsCount > 0 && cycle.paidTurns === cycle.turnsCount;
  const expectedPot = cycle ? cycle.amountPerHead * cycle.totalHeads : 0;

  return (
    <Screen
      header={
        <Header
          title={detail.group.name}
          subtitle={t('groupHeaderSubtitle', {
            members: t(detail.group.membersCount > 1 ? 'memberPlural' : 'memberSingular', { count: detail.group.membersCount }),
            role: isOwner ? t('roleOwner') : t('roleMember'),
          })}
          back
        />
      }
      refreshControl={
        <RefreshControl
          refreshing={groupQuery.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void groupQuery.refetch();
          }}
        />
      }
    >
      <ErrorBanner message={error} />

      {/* Badges d'état en ligne */}
      <View style={styles.badgeRow}>
        <Badge display={groupStatus(detail.group.status)} />
        {cycle ? <Badge display={cycleStatus(cycle.status)} /> : null}
      </View>

      {/* Contenu principal */}
      {!cycle ? (
        <Card>
          <Text style={styles.cardTitle}>{t('groupConditionsToDefine')}</Text>
          <Text style={styles.muted}>
            {isOwner ? t('groupConditionsOwnerMsg') : t('groupConditionsMemberMsg')}
          </Text>
          {isOwner ? (
            <Button
              title={t('groupDefineConditions')}
              onPress={() => router.push(`/groups/${groupId}/conditions`)}
              style={{ marginTop: spacing.md }}
            />
          ) : null}
        </Card>
      ) : (
        <>
          {/* Cycle en cours - affichage hero variant */}
          <Card variant="hero" style={styles.heroCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.heroLabel}>{t('groupCycleLabel', { number: cycle.cycleNumber })}</Text>
              <Badge display={cycleStatus(cycle.status)} small onDark />
            </View>
            <Text style={styles.heroAmount}>{formatFcfa(expectedPot)}</Text>
            <Text style={styles.heroMeta}>
              {t('groupHeroMeta', {
                amount: formatFcfa(cycle.amountPerHead),
                frequency: frequencyLabel(cycle.frequency),
                rounds: t(cycle.totalHeads > 1 ? 'roundPlural' : 'roundSingular', { count: cycle.totalHeads }),
              })}
            </Text>
            {cycle.status === 'ACTIVE' ? (
              <View style={{ marginTop: spacing.md }}>
                <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                  <Text style={styles.heroMeta}>{t('groupTurnsProgress')}</Text>
                  <Text style={styles.heroProgressText}>
                    {t('groupTurnsPaidCount', { paid: cycle.paidTurns, total: cycle.turnsCount })}
                  </Text>
                </View>
                <ProgressBar percent={cycle.progress?.percent ?? 0} onDark />
              </View>
            ) : null}
          </Card>

          {/* Conditions du cycle - format KeyValue varié */}
          <Card>
            <Text style={styles.cardTitle}>{t('invitationConditions')}</Text>
            <KeyValue label={t('invitationAmountPerHead')} value={formatFcfa(cycle.amountPerHead)} strong tabular />
            <KeyValue label={t('invitationFrequency')} value={frequencyLabel(cycle.frequency)} />
            <KeyValue
              label={t('groupHeadsTurnsLabel')}
              value={t('groupHeadsTurnsValue', {
                heads: t(cycle.totalHeads > 1 ? 'headPlural' : 'headSingular', { count: cycle.totalHeads }),
                rounds: t(cycle.totalHeads > 1 ? 'roundPlural' : 'roundSingular', { count: cycle.totalHeads }),
              })}
            />
            <KeyValue label={t('invitationStartDate')} value={formatDate(cycle.startDate)} />
            {cycle.endDate ? <KeyValue label={t('groupEndExpected')} value={formatDate(cycle.endDate)} /> : null}
            {cycle.lateRule ? <KeyValue label={t('invitationLateRule')} value={cycle.lateRule} /> : null}
            {isOwner && ['DRAFT', 'PENDING'].includes(detail.group.status) ? (
              <Button
                title={t('groupEditConditions')}
                variant="outline"
                size="sm"
                onPress={() => router.push(`/groups/${groupId}/conditions`)}
                style={{ marginTop: spacing.md }}
              />
            ) : null}
          </Card>

          {cycle.nextTurn && cycle.status === 'ACTIVE' ? (
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{t('groupCurrentTurn')}</Text>
                <Badge display={turnStatus(cycle.nextTurn.status)} small />
              </View>
              <Text style={styles.turnTitle}>
                {t('groupTurnLine', {
                  turn: cycle.nextTurn.turnNumber,
                  name: initiatorName(cycle.nextTurn.beneficiaryFirstName, cycle.nextTurn.beneficiaryLastName),
                })}
              </Text>
              <Text style={styles.muted}>{t('groupScheduledFor', { date: formatDate(cycle.nextTurn.scheduledDate) })}</Text>
              <Button
                title={t('groupSeeAllTurns')}
                variant="outline"
                size="sm"
                onPress={() => router.push(`/cycles/${cycle.id}/turns`)}
                style={{ marginTop: spacing.md }}
              />
            </Card>
          ) : null}

          {myNextDue && cycle.status === 'ACTIVE' ? (
            <Card variant="tinted">
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>{t('groupNextDueTitle')}</Text>
                <Badge display={contributionStatus(myNextDue.status)} small />
              </View>
              <Text style={styles.amount}>{formatFcfa(myNextDue.amountDue)}</Text>
              <Text style={[styles.muted, { color: colors.primaryDark }]}>
                {t('groupNextDueMeta', {
                  turn: myNextDue.periodNumber,
                  date: formatDate(myNextDue.dueDate),
                  heads: t(myNextDue.headsCount > 1 ? 'headPlural' : 'headSingular', { count: myNextDue.headsCount }),
                })}
              </Text>
              {myNextDue.amountPaid > 0 ? (
                <Text style={[styles.muted, { color: colors.primary }]}>{t('groupAlreadyPaid', { amount: formatFcfa(myNextDue.amountPaid) })}</Text>
              ) : null}
              <View style={{ marginTop: spacing.md }}>
                {myNextDue.pendingPaymentId ? (
                  <Button
                    title={t('groupFollowPending')}
                    variant="secondary"
                    icon="time-outline"
                    onPress={() => router.push(`/payments/${myNextDue.pendingPaymentId}`)}
                  />
                ) : (
                  <Button
                    title={t('groupPayContribution')}
                    icon="card-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/payments/checkout',
                        params: { contributionIds: myNextDue.contributionIds.join(','), groupId },
                      })
                    }
                  />
                )}
              </View>
            </Card>
          ) : null}
          {cycle.status === 'ACTIVE' && !myNextDue ? (
            <InfoBanner message={t('groupAllPaid')} tone="success" />
          ) : null}

          {/* Validation du cycle */}
          {pending ? (
            <Card>
              <Text style={styles.cardTitle}>{t('groupValidationTitle')}</Text>
              <Text style={styles.muted}>
                {cycle.status === 'DRAFT'
                  ? isOwner
                    ? t('groupDraftOwnerMsg')
                    : t('groupDraftMemberMsg')
                  : cycle.status === 'PENDING_VALIDATION'
                    ? t('groupConfirmations', { confirmed: cycle.validation.confirmed, total: cycle.validation.total })
                    : t('groupAllConfirmedMsg')}
              </Text>
              <View style={{ marginTop: spacing.sm }}>
                <ProgressBar percent={cycle.validation.total > 0 ? (cycle.validation.confirmed / cycle.validation.total) * 100 : 0} />
              </View>
              {isOwner && cycle.status === 'DRAFT' ? (
                <Button title={t('groupProposeBtn')} onPress={onValidate} loading={validateCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
              ) : null}
              {cycle.status === 'PENDING_VALIDATION' ? (
                isOwner ? (
                  <Text style={[styles.muted, { marginTop: spacing.sm }]}>{t('groupOwnerAlreadyConfirmed')}</Text>
                ) : cycle.myParticipationStatus === 'CONFIRMED' ? (
                  <View style={{ marginTop: spacing.sm }}>
                    <InfoBanner message={t('groupConfirmedInfo')} tone="success" />
                  </View>
                ) : (
                  <Button title={t('groupConfirmParticipation')} onPress={onValidate} loading={validateCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
                )
              ) : null}
              {isOwner && cycle.status === 'READY' ? (
                <Button title={t('groupStartCycle')} onPress={onStart} loading={startCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
              ) : null}
              {!isOwner ? (
                <Text style={[styles.muted, { marginTop: spacing.sm }]}>
                  {t('groupParticipation', { status: participationStatus(cycle.myParticipationStatus).label })}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {/* Tous les tours versés - propriétaire */}
          {allTurnsPaid && isOwner ? (
            <Card variant="tinted">
              <Text style={[styles.cardTitle, { color: colors.success }]}>{t('groupAllTurnsPaidTitle')}</Text>
              <Button title={t('groupCompleteCycle')} onPress={onComplete} loading={completeCycle.isPending} disabled={busy} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
          {cycle.status === 'COMPLETED' && isOwner ? (
            <Card variant="tinted">
              <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>{t('groupCycleDoneTitle')}</Text>
              <Text style={[styles.muted, { color: colors.primaryDark }]}>
                {t('groupCycleDoneMsg')}
              </Text>
              <Button title={t('groupNewCycle')} onPress={onNewCycle} loading={createNext.isPending} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
        </>
      )}

      {/* Actions du propriétaire */}
      {isOwner ? (
        <>
          <SectionTitle>{t('groupManagement')}</SectionTitle>
          <ListCard>
            <MenuRow
              icon="people-outline"
              title={t('headsTitle')}
              subtitle={cycle && cycle.status === 'DRAFT' ? t('groupHeadsSubtitleDraft') : t('groupHeadsSubtitleLocked')}
              onPress={() => router.push(`/groups/${groupId}/heads`)}
            />
            <MenuRow
              icon="mail-outline"
              title={t('inviteHeader')}
              subtitle={t('groupInviteSubtitle')}
              onPress={() => router.push(`/groups/${groupId}/invite`)}
            />
            <MenuRow
              icon="megaphone-outline"
              title={t('annTitle')}
              subtitle={t('groupAnnOwnerSubtitle')}
              onPress={() => router.push(`/groups/${groupId}/announcements`)}
            />
            <MenuRow
              icon="person-add-outline"
              title={t('membersTitle')}
              subtitle={t('groupMembersOwnerSubtitle')}
              onPress={() => router.push(`/groups/${groupId}/members`)}
            />
            <MenuRow
              icon="time-outline"
              title={t('historyTitle')}
              subtitle={t('groupHistorySubtitle')}
              onPress={() => router.push(`/groups/${groupId}/history`)}
            />
          </ListCard>
        </>
      ) : (
        <>
          <SectionTitle>{t('groupSection')}</SectionTitle>
          <ListCard>
            <MenuRow icon="megaphone-outline" title={t('annTitle')} subtitle={t('groupAnnMemberSubtitle')} onPress={() => router.push(`/groups/${groupId}/announcements`)} />
            <MenuRow icon="people-outline" title={t('membersTitle')} subtitle={t('groupMembersMemberSubtitle')} onPress={() => router.push(`/groups/${groupId}/members`)} />
            <MenuRow icon="time-outline" title={t('historyTitle')} subtitle={t('groupHistorySubtitle')} onPress={() => router.push(`/groups/${groupId}/history`)} />
            {cycle?.status !== 'ACTIVE' ? (
              <MenuRow icon="exit-outline" title={t('groupLeave')} tone="danger" onPress={onLeave} />
            ) : null}
          </ListCard>
        </>
      )}

      {detail.cycles.length > 1 ? (
        <>
          <SectionTitle>{t('groupPreviousCycles')}</SectionTitle>
          {detail.cycles
            .filter((c) => c.id !== cycle?.id)
            .map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cycles/${c.id}/turns`)} style={({ pressed }) => pressed && { opacity: 0.9 }}>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>{t('groupCycleLabel', { number: c.cycleNumber })}</Text>
                    <Badge display={cycleStatus(c.status)} small />
                  </View>
                  <Text style={styles.muted}>
                    {t('groupPreviousMeta', { paid: c.progress.paidTurns, total: c.progress.totalTurns, amount: formatFcfa(c.amountPerHead) })}
                  </Text>
                </Card>
              </Pressable>
            ))}
        </>
      ) : null}

      {!isOwner && !cycle ? <Button title={t('groupLeave')} variant="danger" onPress={onLeave} /> : null}

      <ConfirmDialog
        visible={Boolean(dialogConfig)}
        title={dialogConfig?.title ?? ''}
        message={dialogConfig?.message ?? ''}
        confirmLabel={dialogConfig?.confirmLabel}
        destructive={dialogConfig?.destructive}
        loading={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleConfirm()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  badgeRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
  heroCard: { padding: spacing.xl },
  heroLabel: { ...typography.caption, color: colors.whiteMuted, flex: 1 },
  heroAmount: { ...typography.amountLg, color: colors.white, marginTop: spacing.xs },
  heroMeta: { ...typography.caption, color: colors.whiteMuted, marginTop: 4 },
  heroProgressText: { ...typography.captionStrong, color: colors.white },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: 4 },
  muted: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  turnTitle: { ...typography.bodyStrong, color: colors.text, marginTop: spacing.xs },
  amount: { ...typography.amount, color: colors.primaryDark, marginTop: spacing.xs },
});