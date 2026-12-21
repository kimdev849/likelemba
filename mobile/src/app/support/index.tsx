import React from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { useComplaints } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDateTime } from '@/utils/format';
import { complaintCategoryLabel, complaintStatus } from '@/utils/status';

export default function SupportScreen() {
  const router = useRouter();
  const complaints = useComplaints();

  if (complaints.isLoading && !complaints.data) {
    return (
      <Screen scroll={false}>
        <Header title="Support" back />
        <LoadingState />
      </Screen>
    );
  }
  if (complaints.isError && !complaints.data) {
    return (
      <Screen scroll={false}>
        <Header title="Support" back />
        <ErrorState message={errorMessage(complaints.error)} onRetry={() => complaints.refetch()} />
      </Screen>
    );
  }
  const list = complaints.data?.complaints ?? [];

  return (
    <Screen refreshControl={<RefreshControl refreshing={complaints.isRefetching} onRefresh={() => { void complaints.refetch(); }} />}>
      <Header title="Support et réclamations" subtitle="Signale un problème lié à un paiement ou une cagnotte" back />
      <Button title="Nouvelle réclamation" icon="add" onPress={() => router.push('/support/new')} style={{ marginBottom: spacing.md }} />
      {list.length === 0 ? (
        <Card>
          <EmptyState
            icon="help-buoy-outline"
            title="Aucune réclamation"
            message="Si un paiement n’est pas reconnu ou qu’une cagnotte n’arrive pas, crée une réclamation : elle sera suivie avec sa référence."
          />
        </Card>
      ) : (
        list.map((c) => (
          <Card key={c.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.ref}>{c.reference}</Text>
              <Badge display={complaintStatus(c.status)} small />
            </View>
            <Text style={styles.category}>{complaintCategoryLabel(c.category)}</Text>
            <Text style={styles.desc} numberOfLines={3}>
              {c.description}
            </Text>
            <Text style={styles.meta}>Créée le {formatDateTime(c.createdAt)}</Text>
            {c.resolution ? <Text style={[styles.meta, { color: colors.success }]}>Résolution : {c.resolution}</Text> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ref: { ...typography.captionStrong, color: colors.primaryDark, letterSpacing: 1 },
  category: { ...typography.bodyStrong, color: colors.text, marginTop: spacing.xs },
  desc: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  meta: { ...typography.small, color: colors.textMuted, marginTop: 4 },
});
