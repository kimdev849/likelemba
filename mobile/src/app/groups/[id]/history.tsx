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
import { useI18n, useT } from '@/i18n';

export default function HistoryScreen() {
  const t = useT();
  const language = useI18n((s) => s.language);
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const history = useGroupHistory(groupId);

  if (history.isLoading && !history.data) {
    return (
      <Screen scroll={false} header={<Header title={t('historyTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (history.isError && !history.data) {
    return (
      <Screen scroll={false} header={<Header title={t('historyTitle')} back />}>
        <ErrorState message={errorMessage(history.error)} onRetry={() => history.refetch()} />
      </Screen>
    );
  }
  const events = history.data?.events ?? [];

  return (
    <Screen header={<Header title={t('historyHeader')} subtitle={groupQuery.data?.group.name} back />}>
      {events.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="time-outline" title={t('historyEmptyTitle')} message={t('historyEmptyMsg')} />
        </Card>
      ) : (
        <Card>
          {events.map((e, index) => (
            <View key={e.id} style={styles.row}>
              <View style={styles.dotWrap}>
                <View style={styles.dot} />
                {index < events.length - 1 ? <View style={styles.line} /> : null}
              </View>
              <View style={[styles.eventBody, index < events.length - 1 && { paddingBottom: spacing.md }]}>
                <Text style={styles.message}>{language === 'en' ? e.messageEn ?? e.message : e.message}</Text>
                <Text style={styles.meta}>
                  {formatDateTime(e.createdAt)}
                  {e.actorFirstName ? ` — ${e.actorFirstName}` : ''}
                </Text>
              </View>
            </View>
          ))}
        </Card>
      )}
      <View style={styles.footerRow}>
        <Ionicons name="lock-closed-outline" size={13} color={colors.textMuted} />
        <Text style={styles.footer}>{t('historyFooter')}</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  dotWrap: { width: 14, alignItems: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.primary, marginTop: 6 },
  line: { flex: 1, width: 1.5, backgroundColor: colors.divider, marginTop: 4 },
  eventBody: { flex: 1 },
  message: { ...typography.body, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
  footerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: spacing.sm },
  footer: { ...typography.small, color: colors.textMuted },
});
