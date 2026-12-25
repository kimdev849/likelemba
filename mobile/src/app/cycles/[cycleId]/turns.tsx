import React from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, ProgressBar, SectionTitle } from '@/components/ui';
import { useCycle } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, initiatorName } from '@/utils/format';
import { cycleStatus, turnStatus } from '@/utils/status';
import { useT } from '@/i18n';

export default function TurnsScreen() {
  const t = useT();
  const router = useRouter();
  const { cycleId } = useLocalSearchParams<{ cycleId: string }>();
  const id = String(cycleId ?? '');
  const cycleQuery = useCycle(id);

  if (cycleQuery.isLoading && !cycleQuery.data) {
    return (
      <Screen scroll={false} header={<Header title={t('turnsTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (cycleQuery.isError && !cycleQuery.data) {
    return (
      <Screen scroll={false} header={<Header title={t('turnsTitle')} back />}>
        <ErrorState message={errorMessage(cycleQuery.error)} onRetry={() => cycleQuery.refetch()} />
      </Screen>
    );
  }
  const data = cycleQuery.data;
  if (!data) return null;
  const { cycle, turns, periods } = data;
  const expectedPot = cycle.amountPerHead * cycle.totalHeads;

  return (
    <Screen
      header={
        <Header
          title={t('groupCycleLabel', { number: cycle.cycleNumber })}
          subtitle={t('groupHeadsTurnsValue', {
            heads: t(cycle.totalHeads > 1 ? 'headPlural' : 'headSingular', { count: cycle.totalHeads }),
            rounds: t(cycle.totalHeads > 1 ? 'roundPlural' : 'roundSingular', { count: cycle.totalHeads }),
          })}
          back
        />
      }
      refreshControl={
        <RefreshControl
          refreshing={cycleQuery.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void cycleQuery.refetch();
          }}
        />
      }
    >
      <Card variant="hero">
        <View style={styles.rowBetween}>
          <Text style={styles.heroLabel}>{t('turnsPot')}</Text>
          <Badge display={cycleStatus(cycle.status)} small onDark />
        </View>
        <Text style={styles.heroAmount}>{formatFcfa(expectedPot)}</Text>
        <Text style={styles.heroMeta}>{t('turnsPerShare', { amount: formatFcfa(cycle.amountPerHead) })}</Text>
        {cycle.progress ? (
          <View style={{ marginTop: spacing.md }}>
            <ProgressBar percent={cycle.progress.percent} onDark />
            <Text style={[styles.heroMeta, { marginTop: 6 }]}>
              {t('turnsPaid', { paid: cycle.progress.paidTurns, total: cycle.progress.totalTurns })}
            </Text>
          </View>
        ) : null}
      </Card>

      <SectionTitle>{t('turnsOrder')}</SectionTitle>
      {turns.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="list-outline" title={t('turnsEmptyTitle')} message={t('turnsEmptyMsg')} />
        </Card>
      ) : (
        turns.map((turn) => {
          const period = periods.find((p) => p.periodNumber === turn.turnNumber);
          const status = turnStatus(turn.status);
          const isCurrent = turn.status === 'IN_PROGRESS';
          return (
            <Card key={turn.id} style={isCurrent ? styles.currentTurnCard : undefined}>
              <View style={styles.rowBetween}>
                <View style={styles.turnLeft}>
                  <View style={[styles.turnCircle, turn.status === 'PAID' && { backgroundColor: colors.success }]}>
                    <Text style={styles.turnNumber}>{turn.turnNumber}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{initiatorName(turn.beneficiaryFirstName, turn.beneficiaryLastName)}</Text>
                    <Text style={styles.meta}>{t('turnsScheduled', { date: formatDate(turn.scheduledDate) })}</Text>
                  </View>
                </View>
                <Badge display={status} small />
              </View>
              {period ? (
                <View style={styles.periodWrap}>
                  <Text style={styles.periodText}>
                    {t('turnsCollected', {
                      collected: formatFcfa(period.confirmedTotal),
                      expected: formatFcfa(period.expectedTotal),
                      paid: period.contributorsPaid,
                      total: period.contributorsTotal,
                    })}
                  </Text>
                </View>
              ) : null}
              {turn.status === 'CONTRIBUTIONS_COMPLETE' || turn.status === 'PAYOUT_PENDING' ? (
                <Text style={styles.payoutHint}>
                  {t('turnsPayoutHint')}
                </Text>
              ) : null}
            </Card>
          );
        })
      )}
      <Button title={t('turnsBack')} variant="outline" onPress={() => router.back()} style={{ marginTop: spacing.xs }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  heroLabel: { ...typography.caption, color: colors.whiteMuted },
  heroAmount: { ...typography.amountLg, color: colors.white, marginTop: spacing.xs },
  heroMeta: { ...typography.caption, color: colors.whiteMuted, marginTop: 2 },
  currentTurnCard: { borderColor: colors.primaryBorder, borderWidth: 1.5 },
  turnLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  turnCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  turnNumber: { color: colors.white, fontWeight: '700', fontSize: 14, fontVariant: ['tabular-nums'] },
  name: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  periodWrap: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  periodText: { ...typography.caption, ...typography.tabular, color: colors.textSecondary },
  payoutHint: { ...typography.small, color: colors.warning, marginTop: 6 },
});
