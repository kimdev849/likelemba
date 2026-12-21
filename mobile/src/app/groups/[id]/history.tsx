import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useGroup, useGroupHistory } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDateTime } from '@/utils/format';

export default function HistoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const history = useGroupHistory(groupId);

  if (history.isLoading && !history.data) {
    return (
      <Screen scroll={false}>
        <Header title="Historique" back />
        <LoadingState />
      </Screen>
    );
  }
  if (history.isError && !history.data) {
    return (
      <Screen scroll={false}>
        <Header title="Historique" back />
        <ErrorState message={errorMessage(history.error)} onRetry={() => history.refetch()} />
      </Screen>
    );
  }
  const events = history.data?.events ?? [];

  return (
    <Screen>
      <Header title="Historique du groupe" subtitle={groupQuery.data?.group.name} back />
      {events.length === 0 ? (
        <Card>
          <EmptyState icon="time-outline" title="Aucun événement" />
        </Card>
      ) : (
        events.map((e) => (
          <View key={e.id} style={styles.row}>
            <View style={styles.dotWrap}>
              <View style={styles.dot} />
              <View style={styles.line} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.message}>{e.message}</Text>
              <Text style={styles.meta}>
                {formatDateTime(e.createdAt)}
                {e.actorFirstName ? ` • ${e.actorFirstName}` : ''}
              </Text>
            </View>
          </View>
        ))
      )}
      <Text style={styles.footer}>
        <Ionicons name="lock-closed-outline" size={12} color={colors.textMuted} /> L’historique est conservé après la fin d’un cycle.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.sm },
  dotWrap: { width: 16, alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary, marginTop: 5 },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginTop: 4 },
  message: { ...typography.body, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  footer: { ...typography.small, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
});
