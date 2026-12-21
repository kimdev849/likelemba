import React, { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';
import { Screen, Header } from '@/components/layout';
import { Card, ErrorBanner, ErrorState, InfoBanner, LoadingState } from '@/components/ui';
import { useNotificationPreferences, useUpdateNotificationPreferences } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import type { NotificationPreferences } from '@/types/api';

const ITEMS: Array<{ key: keyof NotificationPreferences; title: string; subtitle: string }> = [
  { key: 'reminders', title: 'Rappels de cotisation', subtitle: 'Échéances proches, retards et démarrage de cycle' },
  { key: 'payments', title: 'Paiements', subtitle: 'Confirmation ou échec de tes paiements' },
  { key: 'payouts', title: 'Cagnottes', subtitle: 'Collecte complète, versement en cours ou versé' },
  { key: 'invitations', title: 'Invitations et groupes', subtitle: 'Invitations, nouveaux membres, validation de cycle' },
  { key: 'announcements', title: 'Annonces', subtitle: 'Messages publiés par le responsable' },
  { key: 'security', title: 'Sécurité', subtitle: 'Alertes de sécurité du compte (toujours actives)' },
];

export default function NotificationSettingsScreen() {
  const query = useNotificationPreferences();
  const update = useUpdateNotificationPreferences();
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (query.data && !prefs) setPrefs(query.data.preferences);
  }, [query.data, prefs]);

  if (query.isLoading && !query.data) {
    return (
      <Screen scroll={false}>
        <Header title="Notifications" back />
        <LoadingState />
      </Screen>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Screen scroll={false}>
        <Header title="Notifications" back />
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
    <Screen>
      <Header title="Notifications" subtitle="Choisis les alertes que tu reçois" back />
      <ErrorBanner message={error} />
      <InfoBanner message="Les confirmations de paiement, de versement et les alertes de sécurité sont toujours envoyées." tone="info" />
      <Card>
        {ITEMS.map((item, index) => (
          <View key={item.key} style={[styles.row, index < ITEMS.length - 1 && styles.rowBorder]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{item.title}</Text>
              <Text style={styles.subtitle}>{item.subtitle}</Text>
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
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  title: { ...typography.bodyStrong, color: colors.text },
  subtitle: { ...typography.small, color: colors.textSecondary, marginTop: 2 },
});
