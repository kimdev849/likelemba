import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, SectionTitle } from '@/components/ui';
import { useHome } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDate, formatFcfa } from '@/utils/format';
import { contributionStatus, groupStatus, turnStatus } from '@/utils/status';

export default function HomeScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const home = useHome();

  if (home.isLoading && !home.data) {
    return (
      <Screen>
        <LoadingState label="Chargement de ton accueil…" />
      </Screen>
    );
  }
  if (home.isError && !home.data) {
    return (
      <Screen>
        <ErrorState message={errorMessage(home.error)} onRetry={() => home.refetch()} />
      </Screen>
    );
  }
  const data = home.data;
  if (!data) return null;

  return (
    <Screen refreshControl={<RefreshControl refreshing={home.isRefetching} onRefresh={() => { void home.refetch(); }} />}>
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.hello}>Bonjour{user?.firstName ? `, ${user.firstName}` : ''}</Text>
          <Text style={styles.sub}>Voici ta situation du moment.</Text>
        </View>
        <Pressable style={styles.bell} onPress={() => router.push('/notifications')}>
          <Ionicons name="notifications-outline" size={22} color={colors.text} />
          {data.unreadNotifications > 0 ? (
            <View style={styles.bellDot}>
              <Text style={styles.bellDotText}>{data.unreadNotifications > 9 ? '9+' : data.unreadNotifications}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Groupes actifs</Text>
          <Text style={styles.summaryValue}>{data.summary.activeGroupsCount}</Text>
          <Text style={styles.summaryHint}>en cours ou en préparation</Text>
        </Card>
        <Card style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Prochaine cotisation</Text>
          <Text style={[styles.summaryValue, { fontSize: 20 }]}>{formatFcfa(data.summary.nextContributionsTotal)}</Text>
          <Text style={styles.summaryHint}>à régler</Text>
        </Card>
      </View>

      {data.summary.nextPayout ? (
        <Card style={{ backgroundColor: colors.primaryLight, borderColor: colors.primaryLight }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Ionicons name="gift-outline" size={22} color={colors.primaryDark} />
            <Text style={[styles.cardTitle, { color: colors.primaryDark, flex: 1 }]}>Ta prochaine cagnotte</Text>
          </View>
          <Text style={[styles.payoutAmount, { color: colors.primaryDark }]}>{formatFcfa(data.summary.nextPayout.amount)}</Text>
          <Text style={[styles.small, { color: colors.primaryDark }]}>
            {data.summary.nextPayout.groupName} • tour {data.summary.nextPayout.turnNumber}/{data.summary.nextPayout.totalTurns} • {formatDate(data.summary.nextPayout.scheduledDate)}
          </Text>
          <Text style={[styles.small, { color: colors.primaryDark, marginTop: 2 }]}>
            Déjà collecté : {formatFcfa(data.summary.nextPayout.netCollected)} (montant prévisionnel)
          </Text>
        </Card>
      ) : null}

      <SectionTitle>Prochaines cotisations</SectionTitle>
      {data.nextContributions.length === 0 ? (
        <Card>
          <EmptyState icon="checkmark-done-outline" title="Rien à payer pour le moment" message="Tes cotisations à venir apparaîtront ici." />
        </Card>
      ) : (
        data.nextContributions.map((c) => {
          const st = contributionStatus(c.status);
          return (
            <Card key={`${c.groupId}-${c.periodId}`}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{c.groupName}</Text>
                <Badge display={st} small />
              </View>
              <Text style={styles.small}>
                Tour {c.periodNumber} • échéance {formatDate(c.dueDate)} • {c.headsCount} tête{c.headsCount > 1 ? 's' : ''}
              </Text>
              <Text style={styles.amount}>{formatFcfa(c.amountDue)}</Text>
              {c.amountPaid > 0 ? <Text style={styles.small}>Déjà payé : {formatFcfa(c.amountPaid)}</Text> : null}
              <View style={{ marginTop: spacing.md }}>
                {c.pendingPaymentId ? (
                  <Button
                    title="Suivre le paiement en attente"
                    variant="secondary"
                    icon="time-outline"
                    onPress={() => router.push(`/payments/${c.pendingPaymentId}`)}
                  />
                ) : (
                  <Button
                    title="Payer maintenant"
                    icon="card-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/payments/checkout',
                        params: { contributionIds: c.contributionIds.join(','), groupId: c.groupId },
                      })
                    }
                  />
                )}
              </View>
            </Card>
          );
        })
      )}

      <SectionTitle
        right={
          <Pressable onPress={() => router.push('/(tabs)/groups')}>
            <Text style={styles.link}>Tout voir</Text>
          </Pressable>
        }
      >
        Mes groupes
      </SectionTitle>
      {data.recentGroups.length === 0 ? (
        <Card>
          <EmptyState icon="people-outline" title="Aucun groupe pour l'instant" message="Crée un groupe ou rejoins-en un avec une invitation." />
          <Button title="Créer un groupe" onPress={() => router.push('/groups/new')} style={{ marginTop: spacing.sm }} />
        </Card>
      ) : (
        data.recentGroups.map((g) => (
          <Pressable key={g.id} onPress={() => router.push(`/groups/${g.id}`)}>
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{g.name}</Text>
                <Badge display={groupStatus(g.status)} small />
              </View>
              <Text style={styles.small}>
                {g.membersCount} membre{g.membersCount > 1 ? 's' : ''}
                {g.role === 'OWNER' ? ' • Responsable' : ''}
              </Text>
            </Card>
          </Pressable>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.md },
  hello: { ...typography.title, color: colors.text },
  sub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  bell: { width: 42, height: 42, borderRadius: 21, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border },
  bellDot: { position: 'absolute', top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  bellDotText: { color: colors.white, fontSize: 10, fontWeight: '700' },
  summaryRow: { flexDirection: 'row', gap: spacing.md },
  summaryCard: { flex: 1, padding: spacing.md, borderRadius: radius.lg },
  summaryLabel: { ...typography.small, color: colors.textSecondary, fontWeight: '600' },
  summaryValue: { ...typography.amount, color: colors.text, marginTop: 4 },
  summaryHint: { ...typography.small, color: colors.textMuted },
  payoutAmount: { ...typography.amount, marginTop: spacing.xs },
  cardTitle: { ...typography.subheading, color: colors.text, flexShrink: 1 },
  amount: { ...typography.heading, color: colors.primaryDark, marginTop: spacing.xs },
  small: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  link: { ...typography.captionStrong, color: colors.primary },
});
