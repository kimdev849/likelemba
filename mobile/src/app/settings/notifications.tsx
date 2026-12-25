import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Screen, Header } from '@/components/layout';
import { ErrorBanner, ErrorState, InfoBanner, ListCard, LoadingState } from '@/components/ui';
import { useNotificationPreferences, useUpdateNotificationPreferences } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useT, type TranslationKey } from '@/i18n';
import { colors, spacing, typography } from '@/theme';
import type { NotificationPreferences } from '@/types/api';

const ITEMS: Array<{ key: keyof NotificationPreferences; title: TranslationKey; subtitle: TranslationKey }> = [
  { key: 'reminders', title: 'prefRemindersTitle', subtitle: 'prefRemindersSub' },
  { key: 'payments', title: 'prefPaymentsTitle', subtitle: 'prefPaymentsSub' },
  { key: 'payouts', title: 'prefPayoutsTitle', subtitle: 'prefPayoutsSub' },
  { key: 'invitations', title: 'prefInvitationsTitle', subtitle: 'prefInvitationsSub' },
  { key: 'announcements', title: 'prefAnnouncementsTitle', subtitle: 'prefAnnouncementsSub' },
  { key: 'security', title: 'prefSecurityTitle', subtitle: 'prefSecuritySub' },
];

export default function NotificationSettingsScreen() {
  const t = useT();
  const query = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (query.data && !prefs) setPrefs(query.data.preferences);
  }, [query.data, prefs]);

  if (query.isLoading && !query.data) {
    return (
      <Screen scroll={false} header={<Header title={t('notifPrefsHeader')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Screen scroll={false} header={<Header title={t('notifPrefsHeader')} back />}>
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      </Screen>
    );
  }

  const toggle = async (key: keyof NotificationPreferences, value: boolean) => {
    if (!prefs) return;
    setError(null);
    const previous = prefs;
    setPrefs({ ...prefs, [key]: value });
    try {
      const res = await update.mutateAsync({ [key]: value });
      setPrefs(res.preferences);
    } catch (e) {
      setPrefs(previous);
      setError(errorMessage(e));
    }
  };

  return (
    <Screen header={<Header title={t('notifPrefsHeader')} subtitle={t('notifPrefsSubtitle')} back />}>
      <ErrorBanner message={error} />
      <InfoBanner message={t('notifPrefsInfo')} tone="info" />
      <ListCard>
        {ITEMS.map((item) => (
          <View key={item.key} style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{t(item.title)}</Text>
              <Text style={styles.subtitle}>{t(item.subtitle)}</Text>
            </View>
            <Switch
              value={prefs ? prefs[item.key] : true}
              onValueChange={(v) => toggle(item.key, v)}
              disabled={item.key === 'security' || update.isPending}
              trackColor={{ false: colors.border, true: colors.primary }}
              thumbColor={colors.white}
            />
          </View>
        ))}
      </ListCard>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
  },
  title: { ...typography.bodyStrong, color: colors.text },
  subtitle: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
});
