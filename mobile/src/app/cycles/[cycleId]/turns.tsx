import React from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, ProgressBar } from '@/components/ui';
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
      <Screen scroll={false}>
        <Header title="Tours du cycle" back />
        <LoadingState />
      </Screen>
    );
  }
  if (cycleQuery.isError && !cycleQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Tours du cycle" back />
        <ErrorState message={errorMessage(cycleQuery.error)} onRetry={() => cycleQuery.refetch()} />
      </Screen>
    );
  }
  const data = cycleQuery.data;
  if (!data) return null;
  const { cycle, turns, periods } = data;
  const expectedPot = cycle.amountPerHead * cycle.totalHeads;

  return (
    <Screen refreshControl={<RefreshControl refreshing={cycleQuery.isRefetching} onRefresh={() => { void cycleQuery.refetch(); }} />}>
      <Header title={`Cycle ${cycle.cycleNumber}`} subtitle={`${cycle.totalHeads} tête${cycle.totalHeads > 1 ? 's' : ''} = ${cycle.totalHeads} tour${cycle.totalHeads > 1 ? 's' : ''}`} back />
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.cardTitle}>Conditions du cycle</Text>
          <Badge display={cycleStatus(cycle.status)} small />
        </View>
        <Text style={styles.meta}>
          {formatFcfa(cycle.amountPerHead)} par tête • cagnotte prévisionnelle {formatFcfa(expectedPot)} (hors frais)
        </Text>
        {cycle.progress ? (
          <View style={{ marginTop: spacing.sm }}>
            <ProgressBar percent={cycle.progress.percent} />
            <Text style={[styles.meta, { marginTop: 4 }]}>
              {cycle.progress.paidTurns}/{cycle.progress.totalTurns} tours versés
            </Text>
          </View>
        ) : null}
      </Card>

      <Text style={styles.sectionTitle}>Ordre des tours</Text>
      {turns.length === 0 ? (
        <Card>
          <EmptyState icon="list-outline" title="Aucun tour" message="L’ordre des tours n’a pas encore été défini." />
        </Card>
      ) : (
        turns.map((t) => {
          const period = periods.find((p) => p.periodNumber === t.turnNumber);
          const status = turnStatus(t.status);
          return (
            <Card key={t.id}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
                  <View style={styles.turnCircle}>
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
                <View style={{ marginTop: spacing.sm }}>
                  <Text style={styles.meta}>
                    Collecté : {formatFcfa(period.confirmedTotal)} / {formatFcfa(period.expectedTotal)} • {period.contributorsPaid}/{period.contributorsTotal} membres à jour
                  </Text>
                </View>
              ) : null}
              {t.status === 'CONTRIBUTIONS_COMPLETE' || t.status === 'PAYOUT_PENDING' ? (
                <Text style={[styles.meta, { color: colors.warning, marginTop: 4 }]}>
                  La cagnotte est disponible pour le bénéficiaire depuis son espace « Paiements ».
                </Text>
              ) : null}
            </Card>
          );
        })
      )}
      <Button title="Retour au groupe" variant="outline" onPress={() => router.back()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text },
  sectionTitle: { ...typography.subheading, color: colors.text, marginTop: spacing.sm, marginBottom: spacing.sm },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  turnCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  turnNumber: { color: colors.white, fontWeight: '700' },
  name: { ...typography.bodyStrong, color: colors.text },
});
