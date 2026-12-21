import React, { useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ErrorBanner, ErrorState, InfoBanner, KeyValue, LoadingState } from '@/components/ui';
import { useInitiatePayout, usePaymentMethods, usePayout, useVerifyPayout } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDateTime, formatFcfa, operatorLabel } from '@/utils/format';
import { payoutStatus } from '@/utils/status';

export default function PayoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const payoutId = String(id ?? '');
  const payoutQuery = usePayout(payoutId);
  const methodsQuery = usePaymentMethods();
  const initiate = useInitiatePayout(payoutId);
  const verify = useVerifyPayout(payoutId);
  const [selectedMethodId, setSelectedMethodId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (payoutQuery.isLoading && !payoutQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Versement" back />
        <LoadingState />
      </Screen>
    );
  }
  if (payoutQuery.isError && !payoutQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Versement" back />
        <ErrorState message={errorMessage(payoutQuery.error)} onRetry={() => payoutQuery.refetch()} />
      </Screen>
    );
  }
  const payout = payoutQuery.data?.payout;
  if (!payout) return null;
  const display = payoutStatus(payout.status);
  const methods = (methodsQuery.data?.paymentMethods ?? []).filter((m) => m.verified);
  const chosenMethod = selectedMethodId ?? methods.find((m) => m.isDefault)?.id ?? methods[0]?.id ?? null;

  const onInitiate = async () => {
    setError(null);
    try {
      await initiate.mutateAsync(chosenMethod ?? undefined);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const onVerify = async () => {
    setError(null);
    try {
      await verify.mutateAsync();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const canRequest = ['CREATED', 'FAILED', 'EXPIRED'].includes(payout.status);
  const isPending = ['INITIATED', 'PENDING', 'VERIFICATION_REQUIRED'].includes(payout.status);

  return (
    <Screen refreshControl={<RefreshControl refreshing={payoutQuery.isRefetching} onRefresh={() => { void payoutQuery.refetch(); }} />}>
      <Header title="Ma cagnotte" subtitle={payout.groupName ?? undefined} back />
      <ErrorBanner message={error} />

      <Card style={{ alignItems: 'center' }}>
        <View style={[styles.statusIcon, { backgroundColor: payout.status === 'SUCCEEDED' ? colors.successLight : colors.primaryLight }]}>
          <Ionicons name="gift-outline" size={32} color={payout.status === 'SUCCEEDED' ? colors.success : colors.primary} />
        </View>
        <Text style={styles.amount}>{formatFcfa(payout.amount)}</Text>
        <Badge display={display} />
        <Text style={styles.meta}>
          {payout.groupName ?? 'Groupe'} • tour {payout.turnNumber ?? '—'}
        </Text>
      </Card>

      {payout.status === 'SUCCEEDED' ? <InfoBanner message="Versement confirmé par le prestataire." tone="success" /> : null}
      {isPending ? (
        <InfoBanner
          message="Versement en cours de traitement. Il sera confirmé uniquement après la réponse du prestataire. Tu peux vérifier le statut."
          tone="warning"
        />
      ) : null}
      {payout.status === 'CREATED' && methods.length === 0 ? (
        <InfoBanner message="Ajoute et vérifie un numéro Mobile Money dans Profil > Moyens de paiement pour recevoir ta cagnotte." tone="warning" />
      ) : null}
      {canRequest && methods.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Recevoir sur</Text>
          {methods.map((m) => {
            const active = chosenMethod === m.id;
            return (
              <Pressable key={m.id} onPress={() => setSelectedMethodId(m.id)} style={[styles.methodRow, active && styles.methodRowActive]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.methodPhone}>{m.phone}</Text>
                  <Text style={styles.methodMeta}>
                    {operatorLabel(m.operator)}
                    {m.isDefault ? ' • par défaut' : ''}
                  </Text>
                </View>
                <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? colors.primary : colors.textMuted} />
              </Pressable>
            );
          })}
          <Button
            title={payout.status === 'CREATED' ? 'Demander le versement' : 'Réessayer le versement'}
            icon="arrow-down-circle-outline"
            onPress={onInitiate}
            loading={initiate.isPending}
            style={{ marginTop: spacing.md }}
          />
          <Text style={styles.small}>
            Le versement est possible uniquement quand toutes les cotisations du tour sont confirmées. Des frais opérateur peuvent s’appliquer.
          </Text>
        </Card>
      ) : null}

      {isPending ? (
        <Button title="Vérifier le statut" icon="refresh" onPress={onVerify} loading={verify.isPending} style={{ marginBottom: spacing.md }} />
      ) : null}

      <Card>
        <Text style={styles.cardTitle}>Détails</Text>
        <KeyValue label="Statut" value={display.label} strong />
        <KeyValue label="Montant net à verser" value={formatFcfa(payout.amount)} strong />
        <KeyValue label="Frais opérateur" value={formatFcfa(payout.providerFee)} />
        <KeyValue label="Opérateur" value={payout.operator ? operatorLabel(payout.operator) : '—'} />
        <KeyValue label="Numéro de réception" value={payout.phoneMasked ?? '—'} />
        <KeyValue label="Référence" value={payout.reference} />
        <KeyValue label="Créé le" value={formatDateTime(payout.createdAt)} />
        <KeyValue label="Mis à jour le" value={formatDateTime(payout.updatedAt)} />
        {payout.failureReason ? <KeyValue label="Motif d’échec" value={payout.failureReason} /> : null}
      </Card>

      {payout.status === 'SUCCEEDED' ? (
        <Card style={{ backgroundColor: colors.primaryLight, borderColor: colors.primaryLight }}>
          <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Reçu de versement</Text>
          <KeyValue label="Application" value={payout.receipt.application} />
          <KeyValue label="Référence" value={payout.receipt.reference} />
          {payout.receipt.providerReference ? <KeyValue label="Référence prestataire" value={payout.receipt.providerReference} /> : null}
          <KeyValue label="Tour" value={String(payout.receipt.turnNumber ?? '—')} />
          <KeyValue label="Montant versé" value={formatFcfa(payout.receipt.amount)} strong />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  statusIcon: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  amount: { ...typography.title, color: colors.text, marginBottom: spacing.xs },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  methodRow: { flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.sm },
  methodRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  methodPhone: { ...typography.bodyStrong, color: colors.text },
  methodMeta: { ...typography.small, color: colors.textSecondary },
  small: { ...typography.small, color: colors.textMuted, marginTop: spacing.sm },
});
