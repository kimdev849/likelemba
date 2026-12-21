import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useGroups } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatFcfa, frequencyLabel } from '@/utils/format';
import { groupStatus } from '@/utils/status';

type Filter = 'all' | 'active' | 'pending' | 'completed';

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'Tous' },
  { value: 'active', label: 'Actifs' },
  { value: 'pending', label: 'En attente' },
  { value: 'completed', label: 'Terminés' },
];

export default function GroupsScreen() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>('all');
  const groups = useGroups(filter === 'all' ? undefined : filter) as ReturnType<typeof useGroups>;
  const list = groups.data?.groups ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={groups.isRefetching} onRefresh={() => { void groups.refetch(); }} />}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Mes groupes</Text>
          <Text style={styles.sub}>Tes tontines et cotisations rotatives</Text>
        </View>
        <Button title="Créer" icon="add" size="sm" onPress={() => router.push('/groups/new')} />
      </View>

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

      {groups.isLoading && !groups.data ? (
        <LoadingState label="Chargement des groupes…" />
      ) : groups.isError && !groups.data ? (
        <ErrorState message={errorMessage(groups.error)} onRetry={() => groups.refetch()} />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon="people-outline"
            title="Aucun groupe"
            message="Crée ton premier groupe ou demande une invitation à un responsable."
          />
          <Button title="Créer un groupe" onPress={() => router.push('/groups/new')} />
        </Card>
      ) : (
        list.map((g) => (
          <Pressable key={g.id} onPress={() => router.push(`/groups/${g.id}`)}>
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {g.name}
                </Text>
                <Badge display={groupStatus(g.status)} small />
              </View>
              <Text style={styles.meta}>
                {g.membersCount} membre{g.membersCount > 1 ? 's' : ''} • {g.role === 'OWNER' ? 'Tu es responsable' : 'Membre'}
              </Text>
              {g.amountPerHead ? (
                <Text style={styles.meta}>
                  {formatFcfa(Number(g.amountPerHead))} par tête • {frequencyLabel(g.frequency)}
                </Text>
              ) : null}
              {g.nextDueDate ? <Text style={styles.meta}>Prochaine échéance : {g.nextDueDate}</Text> : null}
              <View style={styles.openRow}>
                <Text style={styles.openText}>Ouvrir le groupe</Text>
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
  sub: { ...typography.caption, color: colors.textSecondary },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.captionStrong, color: colors.textSecondary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text, flex: 1 },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  openRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: spacing.sm },
  openText: { ...typography.captionStrong, color: colors.primary },
});
