import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  ErrorState,
  InfoBanner,
  KeyValue,
  ListCard,
  LoadingState,
  MenuRow,
  ProgressBar,
  SectionTitle,
} from '@/components/ui';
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
import { colors, spacing, typography } from '@/theme';
import { formatDate, formatFcfa, frequencyLabel, initiatorName } from '@/utils/format';
import { contributionStatus, cycleStatus, groupStatus, participationStatus, turnStatus } from '@/utils/status';

export default function GroupDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'start' | 'complete' | 'newCycle' | 'leave' | null>(null);

  const detail = groupQuery.data;
  const cycle = detail?.cycle ?? null;
  const isOwner = detail?.group.role === 'OWNER';
  const myNextDue = cycle?.myNextDue ?? null;
  const pending = cycle?.status === 'DRAFT' || cycle?.status === 'PENDING_VALIDATION';

  const validateCycle = useValidateCycle(groupId, cycle?.id ?? '');
  const startCycle = useStartCycle(groupId, cycle?.id ?? '');
  const completeCycle = useCompleteCycle(groupId, cycle?.id ?? '');
  const createNext = useCreateNextCycle(groupId);
  const leaveGroup = useLeaveGroup(groupId);
  const updateGroup = useUpdateGroup(groupId);

  if (groupQuery.isLoading && !detail) {
    return (
      <Screen scroll={false} header={<Header title="Groupe" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (groupQuery.isError && !detail) {
    return (
      <Screen scroll={false} header={<Header title="Groupe" back />}>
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
  const onStart = () => setConfirmAction('start');
  const onComplete = () => setConfirmAction('complete');
  const onNewCycle = () => setConfirmAction('newCycle');
  const onLeave = () => setConfirmAction('leave');

  const handleConfirm = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (action === 'start') await run(() => startCycle.mutateAsync());
    else if (action === 'complete') await run(() => completeCycle.mutateAsync());
    else if (action === 'newCycle') {
      await run(() => createNext.mutateAsync({}), () => router.push(`/groups/${groupId}/conditions`));
    } else if (action === 'leave') {
      await run(() => leaveGroup.mutateAsync(), () => router.replace('/(tabs)/groups'));
    }
  };

  const dialogConfig =
    confirmAction === 'start'
      ? {
          title: 'Démarrer le cycle',
          message: 'Les conditions et l’ordre des tours seront verrouillés. Continue ?',
          confirmLabel: 'Démarrer',
          destructive: false,
        }
      : confirmAction === 'complete'
        ? {
            title: 'Terminer le cycle',
            message: 'Tous les tours sont versés. Terminer le cycle et garder l’historique ?',
            confirmLabel: 'Terminer',
            destructive: false,
          }
        : confirmAction === 'newCycle'
          ? {
              title: 'Nouveau cycle',
              message: 'Préparer un nouveau cycle avec les mêmes membres et conditions ?',
              confirmLabel: 'Préparer',
              destructive: false,
            }
          : confirmAction === 'leave'
            ? {
                title: 'Quitter le groupe',
                message: 'Voulez-vous vraiment quitter ce groupe ?',
                confirmLabel: 'Quitter',
                destructive: true,
              }
            : null;

  const busy =
    validateCycle.isPending ||
    startCycle.isPending ||
    completeCycle.isPending ||
    createNext.isPending ||
    leaveGroup.isPending ||
    updateGroup.isPending;
  const allTurnsPaid = cycle?.status === 'ACTIVE' && cycle.turnsCount > 0 && cycle.paidTurns === cycle.turnsCount;
  const expectedPot = cycle ? cycle.amountPerHead * cycle.totalHeads : 0;

  return (
    <Screen
      header={
        <Header
          title={detail.group.name}
          subtitle={`${detail.group.membersCount} membre${detail.group.membersCount > 1 ? 's' : ''} — ${isOwner ? 'Responsable' : 'Membre'}`}
          back
        />
      }
      refreshControl={
        <RefreshControl
          refreshing={groupQuery.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void groupQuery.refetch();
          }}
        />
      }
    >
      <ErrorBanner message={error} />

      {/* Badges d'état en ligne */}
      <View style={styles.badgeRow}>
        <Badge display={groupStatus(detail.group.status)} />
        {cycle ? <Badge display={cycleStatus(cycle.status)} /> : null}
      </View>

      {/* Contenu principal */}
      {!cycle ? (
        <Card>
          <Text style={styles.cardTitle}>Conditions à définir</Text>
          <Text style={styles.muted}>
            {isOwner
              ? 'Définis le montant par tête, la fréquence et la date de départ pour préparer le premier cycle.'
              : 'Le responsable doit encore définir les conditions du cycle.'}
          </Text>
          {isOwner ? (
            <Button
              title="Définir les conditions"
              onPress={() => router.push(`/groups/${groupId}/conditions`)}
              style={{ marginTop: spacing.md }}
            />
          ) : null}
        </Card>
      ) : (
        <>
          {/* Cycle en cours - affichage hero variant */}
          <Card variant="hero" style={styles.heroCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.heroLabel}>Cycle {cycle.cycleNumber}</Text>
              <Badge display={cycleStatus(cycle.status)} small onDark />
            </View>
            <Text style={styles.heroAmount}>{formatFcfa(expectedPot)}</Text>
            <Text style={styles.heroMeta}>
              {formatFcfa(cycle.amountPerHead)} / tête • {frequencyLabel(cycle.frequency)} • {cycle.totalHeads} tour{cycle.totalHeads > 1 ? 's' : ''}
            </Text>
            {cycle.status === 'ACTIVE' ? (
              <View style={{ marginTop: spacing.md }}>
                <View style={[styles.rowBetween, { marginBottom: 6 }]}>
                  <Text style={styles.heroMeta}>Progression des tours</Text>
                  <Text style={styles.heroProgressText}>
                    {cycle.paidTurns}/{cycle.turnsCount} versés
                  </Text>
                </View>
                <ProgressBar percent={cycle.progress?.percent ?? 0} onDark />
              </View>
            ) : null}
          </Card>

          {/* Conditions du cycle - format KeyValue varié */}
          <Card>
            <Text style={styles.cardTitle}>Conditions du cycle</Text>
            <KeyValue label="Montant par tête" value={formatFcfa(cycle.amountPerHead)} strong tabular />
            <KeyValue label="Fréquence" value={frequencyLabel(cycle.frequency)} />
            <KeyValue label="Têtes / tours" value={`${cycle.totalHeads} tête${cycle.totalHeads > 1 ? 's' : ''} = ${cycle.totalHeads} tour${cycle.totalHeads > 1 ? 's' : ''}`} />
            <KeyValue label="Date de début" value={formatDate(cycle.startDate)} />
            {cycle.endDate ? <KeyValue label="Fin prévue" value={formatDate(cycle.endDate)} /> : null}
            {cycle.lateRule ? <KeyValue label="Règle de retard" value={cycle.lateRule} /> : null}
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
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>Tour actuel</Text>
                <Badge display={turnStatus(cycle.nextTurn.status)} small />
              </View>
              <Text style={styles.turnTitle}>
                Tour {cycle.nextTurn.turnNumber} — {initiatorName(cycle.nextTurn.beneficiaryFirstName, cycle.nextTurn.beneficiaryLastName)}
              </Text>
              <Text style={styles.muted}>Prévu le {formatDate(cycle.nextTurn.scheduledDate)}</Text>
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
            <Card variant="tinted">
              <View style={styles.rowBetween}>
                <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Ma prochaine cotisation</Text>
                <Badge display={contributionStatus(myNextDue.status)} small />
              </View>
              <Text style={styles.amount}>{formatFcfa(myNextDue.amountDue)}</Text>
              <Text style={[styles.muted, { color: colors.primaryDark }]}>
                Tour {myNextDue.periodNumber} — échéance le {formatDate(myNextDue.dueDate)} — {myNextDue.headsCount} tête{myNextDue.headsCount > 1 ? 's' : ''}
              </Text>
              {myNextDue.amountPaid > 0 ? (
                <Text style={[styles.muted, { color: colors.primary }]}>Déjà payé : {formatFcfa(myNextDue.amountPaid)}</Text>
              ) : null}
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
          {cycle.status === 'ACTIVE' && !myNextDue ? (
            <InfoBanner message="Toutes tes cotisations de ce cycle sont payées." tone="success" />
          ) : null}

          {/* Validation du cycle */}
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
                  <Text style={[styles.muted, { marginTop: spacing.sm }]}>Tu as déjà confirmé. En attente des autres membres.</Text>
                ) : cycle.myParticipationStatus === 'CONFIRMED' ? (
                  <View style={{ marginTop: spacing.sm }}>
                    <InfoBanner message="Tu as confirmé ta participation." tone="success" />
                  </View>
                ) : (
                  <Button title="Confirmer ma participation" onPress={onValidate} loading={validateCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
                )
              ) : null}
              {isOwner && cycle.status === 'READY' ? (
                <Button title="Démarrer le cycle" onPress={onStart} loading={startCycle.isPending} disabled={busy} style={{ marginTop: spacing.md }} />
              ) : null}
              {!isOwner ? (
                <Text style={[styles.muted, { marginTop: spacing.sm }]}>
                  Ta participation : {participationStatus(cycle.myParticipationStatus).label}
                </Text>
              ) : null}
            </Card>
          ) : null}

          {/* Tous les tours versés - propriétaire */}
          {allTurnsPaid && isOwner ? (
            <Card variant="tinted">
              <Text style={[styles.cardTitle, { color: colors.success }]}>Tous les tours sont versés</Text>
              <Button title="Terminer le cycle" onPress={onComplete} loading={completeCycle.isPending} disabled={busy} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
          {cycle.status === 'COMPLETED' && isOwner ? (
            <Card variant="tinted">
              <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Cycle terminé</Text>
              <Text style={[styles.muted, { color: colors.primaryDark }]}>
                L’historique reste consultable. Prépare un nouveau cycle avec les mêmes membres.
              </Text>
              <Button title="Préparer un nouveau cycle" onPress={onNewCycle} loading={createNext.isPending} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}
        </>
      )}

      {/* Actions du propriétaire */}
      {isOwner ? (
        <>
          <SectionTitle>Gestion du groupe</SectionTitle>
          <ListCard>
            <MenuRow
              icon="people-outline"
              title="Têtes et ordre des tours"
              subtitle={cycle && cycle.status === 'DRAFT' ? 'Attribuer les têtes, définir l’ordre' : 'Verrouillé après proposition'}
              onPress={() => router.push(`/groups/${groupId}/heads`)}
            />
            <MenuRow
              icon="mail-outline"
              title="Inviter des membres"
              subtitle="Partager un code ou un lien d’invitation"
              onPress={() => router.push(`/groups/${groupId}/invite`)}
            />
            <MenuRow
              icon="megaphone-outline"
              title="Annonces"
              subtitle="Informer les membres"
              onPress={() => router.push(`/groups/${groupId}/announcements`)}
            />
            <MenuRow
              icon="person-add-outline"
              title="Membres"
              subtitle="Liste, têtes et transfert de responsabilité"
              onPress={() => router.push(`/groups/${groupId}/members`)}
            />
            <MenuRow
              icon="time-outline"
              title="Historique"
              subtitle="Événements du groupe"
              onPress={() => router.push(`/groups/${groupId}/history`)}
            />
          </ListCard>
        </>
      ) : (
        <>
          <SectionTitle>Le groupe</SectionTitle>
          <ListCard>
            <MenuRow icon="megaphone-outline" title="Annonces" subtitle="Messages du responsable" onPress={() => router.push(`/groups/${groupId}/announcements`)} />
            <MenuRow icon="people-outline" title="Membres" subtitle="Voir qui participe" onPress={() => router.push(`/groups/${groupId}/members`)} />
            <MenuRow icon="time-outline" title="Historique" subtitle="Événements du groupe" onPress={() => router.push(`/groups/${groupId}/history`)} />
            {cycle?.status !== 'ACTIVE' ? (
              <MenuRow icon="exit-outline" title="Quitter le groupe" tone="danger" onPress={onLeave} />
            ) : null}
          </ListCard>
        </>
      )}

      {detail.cycles.length > 1 ? (
        <>
          <SectionTitle>Cycles précédents</SectionTitle>
          {detail.cycles
            .filter((c) => c.id !== cycle?.id)
            .map((c) => (
              <Pressable key={c.id} onPress={() => router.push(`/cycles/${c.id}/turns`)} style={({ pressed }) => pressed && { opacity: 0.9 }}>
                <Card>
                  <View style={styles.rowBetween}>
                    <Text style={styles.cardTitle}>Cycle {c.cycleNumber}</Text>
                    <Badge display={cycleStatus(c.status)} small />
                  </View>
                  <Text style={styles.muted}>
                    {c.progress.paidTurns}/${c.progress.totalTurns} tours versés — {formatFcfa(c.amountPerHead)} / tête
                  </Text>
                </Card>
              </Pressable>
            ))}
        </>
      ) : null}

      {!isOwner && !cycle ? <Button title="Quitter le groupe" variant="danger" onPress={onLeave} /> : null}

      <ConfirmDialog
        visible={Boolean(dialogConfig)}
        title={dialogConfig?.title ?? ''}
        message={dialogConfig?.message ?? ''}
        confirmLabel={dialogConfig?.confirmLabel}
        destructive={dialogConfig?.destructive}
        loading={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleConfirm()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  badgeRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
  heroCard: { padding: spacing.xl },
  heroLabel: { ...typography.caption, color: colors.whiteMuted, flex: 1 },
  heroAmount: { ...typography.amountLg, color: colors.white, marginTop: spacing.xs },
  heroMeta: { ...typography.caption, color: colors.whiteMuted, marginTop: 4 },
  heroProgressText: { ...typography.captionStrong, color: colors.white },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: 4 },
  muted: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  turnTitle: { ...typography.bodyStrong, color: colors.text, marginTop: spacing.xs },
  amount: { ...typography.amount, color: colors.primaryDark, marginTop: spacing.xs },
});