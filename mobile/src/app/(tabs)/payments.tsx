import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Badge, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useTransactions } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDateTime, formatFcfa } from '@/utils/format';
import { paymentStatus, payoutStatus } from '@/utils/status';

type Filter = 'all' | 'contributions' | 'payouts' | 'pending' | 'failed';
const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'Tout' },
  { value: 'contributions', label: 'Cotisations' },
  { value: 'payouts', label: 'Versements' },
  { value: 'pending', label: 'En attente' },
  { value: 'failed', label: 'Échoués' },
];

export default function PaymentsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const tx = useTransactions(filter);
  const items = tx.data?.transactions ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={tx.isRefetching} onRefresh={() => { void tx.refetch(); }} />}>
      <Text style={styles.title}>Mes paiements</Text>
      <Text style={[styles.sub, { marginBottom: spacing.md }]}>
        Historique de tes cotisations et de tes versements. Un paiement en attente n’est jamais compté comme réussi.
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: spacing.md }}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {FILTERS.map((f) => {
            const active = filter === f.value;
            return (
              <Pressable key={f.value} onPress={() => setFilter(f.value)} style={[styles.chip, active && styles.chipActive]}>
                <Text style={[styles.chipText, active && { color: colors.white }]}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>

      {tx.isLoading && !tx.data ? (
        <LoadingState />
      ) : tx.isError && !tx.data ? (
        <ErrorState message={errorMessage(tx.error)} onRetry={() => tx.refetch()} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon="receipt-outline" title="Aucune opération" message="Tes paiements et versements apparaîtront ici." />
        </Card>
      ) : (
        items.map((t) => {
          const isPayout = t.type === 'PAYOUT';
          const display = isPayout ? payoutStatus(t.status) : paymentStatus(t.status);
          return (
            <Pressable
              key={`${t.type}-${t.id}`}
              onPress={() => router.push(isPayout ? `/payouts/${t.id}` : `/payments/${t.id}`)}
            >
              <Card>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
                    <View style={[styles.iconWrap, { backgroundColor: isPayout ? colors.successLight : colors.primaryLight }]}>
                      <Ionicons
                        name={isPayout ? 'arrow-down-outline' : 'arrow-up-outline'}
                        size={16}
                        color={isPayout ? colors.success : colors.primary}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {isPayout ? 'Cagnotte reçue' : 'Cotisation'} • {t.groupName ?? 'Groupe'}
                      </Text>
                      <Text style={styles.meta}>
                        {formatDateTime(t.createdAt)}
                        {isPayout && t.turnNumber ? ` • tour ${t.turnNumber}` : ''}
                      </Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end', gap: 4 }}>
                    <Text style={[styles.amount, isPayout && { color: colors.success }]}>
                      {isPayout ? '+' : '−'}
                      {formatFcfa(t.amount)}
                    </Text>
                    <Badge display={display} small />
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.title, color: colors.text },
  sub: { ...typography.caption, color: colors.textSecondary },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.captionStrong, color: colors.textSecondary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  iconWrap: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  amount: { ...typography.bodyStrong, color: colors.text },
});
