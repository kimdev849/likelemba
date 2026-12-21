import React, { useState } from 'react';
import { Alert, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ErrorBanner, InfoBanner, KeyValue, MenuRow, ProgressBar, SectionTitle } from '@/components/ui';
import { LoadingState, ErrorState } from '@/components/ui';
import {
  useCompleteCycle,
  useCreateNextCycle,
  useGroup,
  useLeaveGroup,
  useStartCycle,
  useUpdateGroup,
  useValidateCycle,
} from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, frequencyLabel, initiatorName } from '@/utils/format';
import { contributionStatus, cycleStatus, groupStatus, participationStatus, turnStatus } from '@/utils/status';

export default function GroupDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const [error, setError] = useState<string | null>(null);

  const detail = groupQuery.data;
  const cycle = detail?.cycle ?? null;
  const isOwner = detail?.group.role === 'OWNER';

  const validateCycle = useValidateCycle(groupId, cycle?.id ?? '');
  const startCycle = useStartCycle(groupId, cycle?.id ?? '');
  const completeCycle = useCompleteCycle(groupId, cycle?.id ?? '');
  const createNext = useCreateNextCycle(groupId);
  const leaveGroup = useLeaveGroup(groupId);
  const updateGroup = useUpdateGroup(groupId);

  if (groupQuery.isLoading && !detail) {
    return (
      <Screen scroll={false}>
        <Header title="Groupe" back />
        <LoadingState />
      </Screen>
    );
  }
  if (groupQuery.isError && !detail) {
    return (
      <Screen scroll={false}>
        <Header title="Groupe" back />
        <ErrorState message={errorMessage(groupQuery.error)} onRetry={() => groupQuery.refetch()} />
      </Screen>
    );
  }
  if (!detail) return null;

  const run = async (fn: () => Promise<unknown>, onDone?: () => void) => {
    setError(null);
    try {
      await fn();
      onDone?.();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onValidate = () => run(() => validateCycle.mutateAsync());
  const onStart = () =>
    Alert.alert('Démarrer le cycle', 'Les conditions et l’ordre des tours seront verrouillés. Continuer ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Démarrer', onPress: () => void run(() => startCycle.mutateAsync()) },
    ]);
  const onComplete = () =>
    Alert.alert('Terminer le cycle', 'Tous les tours sont versés. Terminer le cycle et conserver l’historique ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Terminer', onPress: () => void run(() => completeCycle.mutateAsync()) },
    ]);
  const onNewCycle = () =>
    Alert.alert('Nouveau cycle', 'Préparer un nouveau cycle avec les mêmes membres et conditions ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Préparer',
        onPress: () => void run(() => createNext.mutateAsync({}), () => router.push(`/groups/${groupId}/conditions`)),
      },
    ]);
  const onLeave = () =>
    Alert.alert('Quitter le groupe', 'Veux-tu vraiment quitter ce groupe ?', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Quitter',
        style: 'destructive',
        onPress: () => void run(() => leaveGroup.mutateAsync(), () => router.replace('/(tabs)/groups')),
      },
    ]);

  const busy = validateCycle.isPending || startCycle.isPending || completeCycle.isPending || createNext.isPending || leaveGroup.isPending || updateGroup.isPending;
  const pending = cycle && ['DRAFT', 'PENDING_VALIDATION', 'READY'].includes(cycle.status);
  const allTurnsPaid = cycle?.status === 'ACTIVE' && cycle.turnsCount > 0 && cycle.paidTurns === cycle.turnsCount;
  const myNextDue = cycle?.myNextDue ?? null;
  const expectedPot = cycle ? cycle.amountPerHead * cycle.totalHeads : 0;

  return (
    <Screen refreshControl={<RefreshControl refreshing={groupQuery.isRefetching} onRefresh={() => { void groupQuery.refetch(); }} />}>
      <Header title={detail.group.name} subtitle={`${detail.group.membersCount} membre${detail.group.membersCount > 1 ? 's' : ''} • ${isOwner ? 'Responsable' : 'Membre'}`} back />
      <ErrorBanner message={error} />

      <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' }}>
        <Badge display={groupStatus(detail.group.status)} />
        {cycle ? <Badge display={cycleStatus(cycle.status)} /> : null}
      </View>

      {!cycle ? (
        <Card>
          <Text style={styles.cardTitle}>Conditions à définir</Text>
          <Text style={styles.muted}>
            {isOwner
              ? 'Indique le montant par tête, la fréquence et la date de départ pour préparer le premier cycle.'
              : 'Le responsable doit encore définir les conditions du cycle.'}
          </Text>
          {isOwner ? (
            <Button title="Définir les conditions" onPress={() => router.push(`/groups/${groupId}/conditions`)} style={{ marginTop: spacing.md }} />
          ) : null}
        </Card>
      ) : (
        <>
          <Card>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>Cycle {cycle.cycleNumber}</Text>
              <Badge display={cycleStatus(cycle.status)} small />
            </View>
            <KeyValue label="Montant par tête" value={formatFcfa(cycle.amountPerHead)} strong />
            <KeyValue label="Fréquence" value={frequencyLabel(cycle.frequency)} />
            <KeyValue label="Têtes / tours" value={`${cycle.totalHeads} tête${cycle.totalHeads > 1 ? 's' : ''} = ${cycle.totalHeads} tour${cycle.totalHeads > 1 ? 's' : ''}`} />
            <KeyValue label="Cagnotte prévisionnelle" value={formatFcfa(expectedPot)} />
            <KeyValue label="Date de début" value={formatDate(cycle.startDate)} />
            {cycle.endDate ? <KeyValue label="Fin prévue" value={formatDate(cycle.endDate)} /> : null}
            {cycle.lateRule ? <KeyValue label="Règle de retard" value={cycle.lateRule} /> : null}
            {cycle.status === 'ACTIVE' ? (
              <View style={{ marginTop: spacing.sm }}>
                <View style={styles.rowBetween}>
                  <Text style={styles.muted}>Progression des tours</Text>
                  <Text style={styles.captionStrong}>
                    {cycle.paidTurns}/{cycle.turnsCount} versés
                  </Text>
                </View>
                <ProgressBar percent={cycle.progress?.percent ?? 0} />
              </View>
            ) : null}
            {isOwner && ['DRAFT', 'PENDING'].includes(detail.group.status) ? (
              <Button
                title="Modifier les conditions"
                variant="outline"
                size="sm"
                onPress={() => router.push(`/groups/${groupId}/conditions`)}
                style={{ marginTop: spacing.md }}
              />
            ) : null}
          </Card>

          {cycle.nextTurn && cycle.status === 'ACTIVE' ? (
            <Card>
              <Text style={styles.cardTitle}>Tour actuel</Text>
              <Text style={styles.turnTitle}>
                Tour {cycle.nextTurn.turnNumber} • {initiatorName(cycle.nextTurn.beneficiaryFirstName, cycle.nextTurn.beneficiaryLastName)}
              </Text>
              <Text style={styles.muted}>Prévu le {formatDate(cycle.nextTurn.scheduledDate)}</Text>
              <View style={{ marginTop: spacing.sm }}>
                <Badge display={turnStatus(cycle.nextTurn.status)} small />
              </View>
              <Button
                title="Voir tous les tours"
                variant="outline"
                size="sm"
                onPress={() => router.push(`/cycles/${cycle.id}/turns`)}
                style={{ marginTop: spacing.md }}
              />
            </Card>
          ) : null}

          {myNextDue && cycle.status === 'ACTIVE' ? (
            <Card style={{ borderColor: colors.primary, borderWidth: 1.5 }}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Ma prochaine cotisation</Text>
                <Badge display={contributionStatus(myNextDue.status)} small />
              </View>
              <Text style={styles.amount}>{formatFcfa(myNextDue.amountDue)}</Text>
              <Text style={styles.muted}>
                Tour {myNextDue.periodNumber} • échéance {formatDate(myNextDue.dueDate)} • {myNextDue.headsCount} tête{myNextDue.headsCount > 1 ? 's' : ''} à payer
              </Text>
              {myNextDue.amountPaid > 0 ? <Text style={styles.muted}>Déjà payé : {formatFcfa(myNextDue.amountPaid)}</Text> : null}
              <View style={{ marginTop: spacing.md }}>
                {myNextDue.pendingPaymentId ? (
                  <Button
                    title="Suivre le paiement en attente"
                    variant="secondary"
                    icon="time-outline"
                    onPress={() => router.push(`/payments/${myNextDue.pendingPaymentId}`)}
                  />
                ) : (
                  <Button
                    title="Payer ma cotisation"
                    icon="card-outline"
                    onPress={() =>
                      router.push({
                        pathname: '/payments/checkout',
                        params: { contributionIds: myNextDue.contributionIds.join(','), groupId },
                      })
                    }
                  />
                )}
              </View>
            </Card>
          ) : null}
          {cycle.status === 'ACTIVE' && !myNextDue ? <InfoBanner message="Toutes tes cotisations de ce cycle sont payées." tone="success" /> : null}

          {/* Validation flow */}
          {pending ? (
            <Card>
              <Text style={styles.cardTitle}>Validation du cycle</Text>
              <Text style={styles.muted}>
                {cycle.status === 'DRAFT'
                  ? isOwner
                    ? 'Vérifie les têtes et l’ordre des tours, puis propose le cycle aux membres.'
                    : 'En attente de la proposition du responsable.'
                  : cycle.status === 'PENDING_VALIDATION'
                    ? `Confirmations : ${cycle.validation.confirmed}/${cycle.validation.total}. Chaque membre doit confirmer sa participation.`
                    : 'Tous les membres ont confirmé. Le responsable peut démarrer le cycle.'}
              </Text>
              <View style={{ marginTop: spacing.sm }}>
                <ProgressBar percent={cycle.validation.total > 0 ? (cycle.validation.confirmed / cycle.validation.total) * 100 : 0} />
              </View>
              {isOwner && cycle.status === 'DRAFT' ? (
                <Button title="Proposer le cycle aux membres" onPress={onValidate} loading={validateCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
              ) : null}
              {cycle.status === 'PENDING_VALIDATION' ? (
                isOwner ? (
                  <Text style={[styles.muted, { marginTop: spacing.sm }]}>Tu as déjà confirmé. Attends les autres membres.</Text>
                ) : cycle.myParticipationStatus === 'CONFIRMED' ? (
                  <InfoBanner message="Tu as confirmé ta participation." tone="success" />
                ) : (
                  <Button title="Confirmer ma participation" onPress={onValidate} loading={validateCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
                )
              ) : null}
              {isOwner && cycle.status === 'READY' ? (
                <Button title="Démarrer le cycle" onPress={onStart} loading={startCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
              ) : null}
              {!isOwner ? <Text style={[styles.muted, { marginTop: spacing.sm }]}>Ta participation : {participationStatus(cycle.myParticipationStatus).label}</Text> : null}
            </Card>
          ) : null}

          {allTurnsPaid && isOwner ? (
            <Card style={{ backgroundColor: colors.successLight, borderColor: colors.successLight }}>
              <Text style={[styles.cardTitle, { color: colors.success }]}>Tous les tours sont versés</Text>
              <Button title="Terminer le cycle" onPress={onComplete} loading={completeCycle.isPending} disabled={busy} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
          {cycle.status === 'COMPLETED' && isOwner ? (
            <Card style={{ backgroundColor: colors.primaryLight, borderColor: colors.primaryLight }}>
              <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Cycle terminé</Text>
              <Text style={[styles.muted, { color: colors.primaryDark }]}>
                L’historique reste consultable. Prépare un nouveau cycle avec les mêmes membres.
              </Text>
              <Button title="Préparer un nouveau cycle" onPress={onNewCycle} loading={createNext.isPending} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
        </>
      )}

      {/* Owner tools */}
      {isOwner ? (
        <>
          <SectionTitle>Gestion du groupe</SectionTitle>
          <Card>
            <MenuRow icon="people-outline" title="Têtes et ordre des tours" subtitle={cycle && cycle.status === 'DRAFT' ? 'Attribuer les têtes, définir l’ordre' : 'Verrouillé après proposition'} onPress={() => router.push(`/groups/${groupId}/heads`)} />
            <MenuRow icon="mail-outline" title="Inviter des membres" subtitle="Partager un code ou un lien d’invitation" onPress={() => router.push(`/groups/${groupId}/invite`)} />
            <MenuRow icon="megaphone-outline" title="Annonces" subtitle="Informer les membres" onPress={() => router.push(`/groups/${groupId}/announcements`)} />
            <MenuRow icon="person-add-outline" title="Membres" subtitle="Liste, têtes et transfert de responsabilité" onPress={() => router.push(`/groups/${groupId}/members`)} />
            <MenuRow icon="time-outline" title="Historique" subtitle="Événements du groupe" onPress={() => router.push(`/groups/${groupId}/history`)} />
          </Card>
        </>
      ) : (
        <>
          <SectionTitle>Le groupe</SectionTitle>
          <Card>
            <MenuRow icon="megaphone-outline" title="Annonces" subtitle="Messages du responsable" onPress={() => router.push(`/groups/${groupId}/announcements`)} />
            <MenuRow icon="people-outline" title="Membres" subtitle="Voir qui participe" onPress={() => router.push(`/groups/${groupId}/members`)} />
            <MenuRow icon="time-outline" title="Historique" subtitle="Événements du groupe" onPress={() => router.push(`/groups/${groupId}/history`)} />
            {cycle?.status !== 'ACTIVE' ? (
              <MenuRow icon="exit-outline" title="Quitter le groupe" tone="danger" onPress={onLeave} />
            ) : null}
          </Card>
        </>
      )}

      {detail.cycles.length > 1 ? (
        <>
          <SectionTitle>Cycles précédents</SectionTitle>
          {detail.cycles
            .filter((c) => c.id !== cycle?.id)
            .map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cycles/${c.id}/turns`)}>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>Cycle {c.cycleNumber}</Text>
                    <Badge display={cycleStatus(c.status)} small />
                  </View>
                  <Text style={styles.muted}>
                    {c.progress.paidTurns}/{c.progress.totalTurns} tours versés • {formatFcfa(c.amountPerHead)} par tête
                  </Text>
                </Card>
              </Pressable>
            ))}
        </>
      ) : null}

      {!isOwner && !cycle ? <Button title="Quitter le groupe" variant="danger" onPress={onLeave} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text },
  muted: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  captionStrong: { ...typography.captionStrong, color: colors.text },
  turnTitle: { ...typography.bodyStrong, color: colors.text, marginTop: spacing.xs },
  amount: { ...typography.amount, color: colors.primaryDark, marginTop: spacing.xs },
});
