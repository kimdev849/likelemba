import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Badge, Card, Chip, EmptyState, ErrorState, ListCard, ListSkeleton } from '@/components/ui';
import { useTransactions } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useT } from '@/i18n';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDateTime, formatFcfa } from '@/utils/format';
import { paymentStatus, payoutStatus } from '@/utils/status';

type Filter = 'all' | 'contributions' | 'payouts' | 'pending' | 'failed';

export default function PaymentsScreen() {
  const router = useRouter();
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const tx = useTransactions(filter);
  const items = tx.data?.transactions ?? [];

  const filters: Array<{ value: Filter; label: string }> = [
    { value: 'all', label: t('filterEverything') },
    { value: 'contributions', label: t('filterContributions') },
    { value: 'payouts', label: t('filterPayouts') },
    { value: 'pending', label: t('filterPending') },
    { value: 'failed', label: t('filterFailed') },
  ];

  return (
    <Screen
      inTab
      refreshControl={
        <RefreshControl
          refreshing={tx.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void tx.refetch();
          }}
        />
      }
    >
      <Text style={styles.title}>{t('paymentsTitle')}</Text>
      <Text style={styles.sub}>{t('paymentsSubtitle')}</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterRow}>
        {filters.map((f) => (
          <Chip key={f.value} label={f.label} active={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
      </ScrollView>

      {tx.isLoading && !tx.data ? (
        <ListSkeleton count={4} />
      ) : tx.isError && !tx.data ? (
        <ErrorState message={errorMessage(tx.error)} onRetry={() => tx.refetch()} />
      ) : items.length === 0 ? (
        <Card variant="flat">
          <EmptyState
            icon="receipt-outline"
            title={t('noOperationTitle')}
            message={t('noOperationMessage')}
          />
        </Card>
      ) : (
        <ListCard>
          {items.map((item) => {
            const isPayout = item.type === 'PAYOUT';
            const display = isPayout ? payoutStatus(item.status) : paymentStatus(item.status);
            return (
              <Pressable
                key={`${item.type}-${item.id}`}
                onPress={() => router.push(isPayout ? `/payouts/${item.id}` : `/payments/${item.id}`)}
                style={({ pressed }) => [styles.txRow, pressed && { backgroundColor: colors.surfaceSubtle }]}
              >
                <View style={[styles.iconWrap, { backgroundColor: isPayout ? colors.successLight : colors.surfaceSubtle }]}>
                  <Ionicons
                    name={isPayout ? 'arrow-down' : 'arrow-up'}
                    size={16}
                    color={isPayout ? colors.success : colors.textSecondary}
                  />
                </View>
                <View style={styles.txInfo}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {isPayout ? t('payout') : t('contribution')} — {item.groupName ?? t('groupFallback')}
                  </Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {formatDateTime(item.createdAt)}
                    {isPayout && item.turnNumber ? t('turnSuffix', { turn: item.turnNumber }) : ''}
                  </Text>
                  <View style={{ marginTop: 4 }}>
                    <Badge display={display} small />
                  </View>
                </View>
                <Text style={[styles.amount, isPayout && { color: colors.success }]}>
                  {isPayout ? '+' : '−'}
                  {formatFcfa(item.amount)}
                </Text>
              </Pressable>
            );
          })}
        </ListCard>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.title, color: colors.text },
  sub: { ...typography.caption, color: colors.textSecondary, marginTop: 2, marginBottom: spacing.md },
  filterScroll: { marginBottom: spacing.md, flexGrow: 0 },
  filterRow: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  iconWrap: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  txInfo: { flex: 1 },
  cardTitle: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  amount: { ...typography.bodyStrong, ...typography.tabular, color: colors.text },
});
