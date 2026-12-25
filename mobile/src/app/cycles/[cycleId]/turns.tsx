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

export default function TurnsScreen() {
  const router = useRouter();
  const { cycleId } = useLocalSearchParams<{ cycleId: string }>();
  const id = String(cycleId ?? '');
  const cycleQuery = useCycle(id);

  if (cycleQuery.isLoading && !cycleQuery.data) {
    return (
      <Screen scroll={false} header={<Header title="Tours du cycle" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (cycleQuery.isError && !cycleQuery.data) {
    return (
      <Screen scroll={false} header={<Header title="Tours du cycle" back />}>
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
          title={`Cycle ${cycle.cycleNumber}`}
          subtitle={`${cycle.totalHeads} tête${cycle.totalHeads > 1 ? 's' : ''} = ${cycle.totalHeads} tour${cycle.totalHeads > 1 ? 's' : ''}`}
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
          <Text style={styles.heroLabel}>Cagnotte prévisionnelle</Text>
          <Badge display={cycleStatus(cycle.status)} small onDark />
        </View>
        <Text style={styles.heroAmount}>{formatFcfa(expectedPot)}</Text>
        <Text style={styles.heroMeta}>{formatFcfa(cycle.amountPerHead)} par tête (hors frais opérateur)</Text>
        {cycle.progress ? (
          <View style={{ marginTop: spacing.md }}>
            <ProgressBar percent={cycle.progress.percent} onDark />
            <Text style={[styles.heroMeta, { marginTop: 6 }]}>
              {cycle.progress.paidTurns}/{cycle.progress.totalTurns} tours versés
            </Text>
          </View>
        ) : null}
      </Card>

      <SectionTitle>Ordre des tours</SectionTitle>
      {turns.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="list-outline" title="Aucun tour" message="L’ordre des tours n’a pas encore été défini." />
        </Card>
      ) : (
        turns.map((t) => {
          const period = periods.find((p) => p.periodNumber === t.turnNumber);
          const status = turnStatus(t.status);
          const isCurrent = t.status === 'IN_PROGRESS';
          return (
            <Card key={t.id} style={isCurrent ? styles.currentTurnCard : undefined}>
              <View style={styles.rowBetween}>
                <View style={styles.turnLeft}>
                  <View style={[styles.turnCircle, t.status === 'PAID' && { backgroundColor: colors.success }]}>
                    <Text style={styles.turnNumber}>{t.turnNumber}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{initiatorName(t.beneficiaryFirstName, t.beneficiaryLastName)}</Text>
                    <Text style={styles.meta}>Prévu le {formatDate(t.scheduledDate)}</Text>
                  </View>
                </View>
                <Badge display={status} small />
              </View>
              {period ? (
                <View style={styles.periodWrap}>
                  <Text style={styles.periodText}>
                    Collecté : {formatFcfa(period.confirmedTotal)} / {formatFcfa(period.expectedTotal)} — {period.contributorsPaid}/{period.contributorsTotal} à jour
                  </Text>
                </View>
              ) : null}
              {t.status === 'CONTRIBUTIONS_COMPLETE' || t.status === 'PAYOUT_PENDING' ? (
                <Text style={styles.payoutHint}>
                  La cagnotte est disponible pour le bénéficiaire dans son onglet Paiements.
                </Text>
              ) : null}
            </Card>
          );
        })
      )}
      <Button title="Retour au groupe" variant="outline" onPress={() => router.back()} style={{ marginTop: spacing.xs }} />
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
