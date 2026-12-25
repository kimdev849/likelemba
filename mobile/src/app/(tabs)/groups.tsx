import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Badge, Button, Card, Chip, EmptyState, ErrorState, ListSkeleton } from '@/components/ui';
import { useGroups } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useT } from '@/i18n';
import { colors, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, frequencyLabel } from '@/utils/format';
import { groupStatus } from '@/utils/status';

type Filter = 'all' | 'active' | 'pending' | 'completed';

export default function GroupsScreen() {
  const router = useRouter();
  const t = useT();
  const [filter, setFilter] = useState<Filter>('all');
  const groups = useGroups(filter === 'all' ? undefined : filter);
  const list = groups.data?.groups ?? [];

  const filters: Array<{ value: Filter; label: string }> = [
    { value: 'all', label: t('filterAll') },
    { value: 'active', label: t('filterActive') },
    { value: 'pending', label: t('filterPending') },
    { value: 'completed', label: t('filterCompleted') },
  ];

  return (
    <Screen
      inTab
      refreshControl={
        <RefreshControl
          refreshing={groups.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void groups.refetch();
          }}
        />
      }
    >
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{t('groupsTitle')}</Text>
        </View>
        <Button title={t('create')} icon="add" size="sm" onPress={() => router.push('/groups/new')} />
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll} contentContainerStyle={styles.filterRow}>
        {filters.map((f) => (
          <Chip key={f.value} label={f.label} active={filter === f.value} onPress={() => setFilter(f.value)} />
        ))}
      </ScrollView>

      {groups.isLoading && !groups.data ? (
        <ListSkeleton count={4} />
      ) : groups.isError && !groups.data ? (
        <ErrorState message={errorMessage(groups.error)} onRetry={() => groups.refetch()} />
      ) : list.length === 0 ? (
        <Card variant="flat">
          <EmptyState
            icon="people-outline"
            title={filter === 'all' ? t('noGroupTitle') : t('noGroupFilteredTitle')}
            message={filter === 'all' ? t('noGroupMessage') : t('noGroupFilteredMessage')}
          />
          {filter === 'all' ? (
            <Button title={t('createGroup')} onPress={() => router.push('/groups/new')} />
          ) : null}
        </Card>
      ) : (
        list.map((g) => (
          <Pressable
            key={g.id}
            onPress={() => router.push(`/groups/${g.id}`)}
            style={({ pressed }) => pressed && { opacity: 0.9 }}
          >
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {g.name}
                </Text>
                <Badge display={groupStatus(g.status)} small />
              </View>
              <Text style={styles.meta}>
                {t(g.membersCount > 1 ? 'memberPlural' : 'memberSingular', { count: g.membersCount })} —{' '}
                {g.role === 'OWNER' ? t('roleOwner') : t('roleMember')}
              </Text>
              {g.amountPerHead ? (
                <View style={styles.detailsRow}>
                  <Text style={styles.amount}>
                    {formatFcfa(Number(g.amountPerHead))}
                    <Text style={styles.amountUnit}> {t('perHead')}</Text>
                  </Text>
                  <Text style={styles.meta}>{frequencyLabel(g.frequency)}</Text>
                </View>
              ) : null}
              <View style={styles.cardFooter}>
                <Text style={styles.footerText}>
                  {g.nextDueDate
                    ? t('nextDue', { date: formatDate(g.nextDueDate) })
                    : t('seeDetails')}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.primary} />
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md, gap: spacing.md },
  title: { ...typography.title, color: colors.text },
  filterScroll: { marginBottom: spacing.md, flexGrow: 0 },
  filterRow: { flexDirection: 'row', gap: spacing.sm, paddingRight: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text, flex: 1 },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 3 },
  detailsRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: spacing.sm, gap: spacing.sm },
  amount: { ...typography.subheading, ...typography.tabular, color: colors.primaryDark },
  amountUnit: { ...typography.caption, color: colors.textSecondary, fontWeight: '400' },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  footerText: { ...typography.captionStrong, color: colors.primary },
});
