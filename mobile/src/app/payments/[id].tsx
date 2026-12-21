import React, { useState } from 'react';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ErrorBanner, ErrorState, InfoBanner, KeyValue, LoadingState } from '@/components/ui';
import { usePayment, useVerifyPayment } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { formatDate, formatDateTime, formatFcfa, operatorLabel } from '@/utils/format';
import { paymentStatus } from '@/utils/status';

export default function PaymentDetailScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const paymentId = String(id ?? '');
  const paymentQuery = usePayment(paymentId);
  const verify = useVerifyPayment(paymentId);
  const [error, setError] = useState<string | null>(null);

  if (paymentQuery.isLoading && !paymentQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Paiement" back />
        <LoadingState />
      </Screen>
    );
  }
  if (paymentQuery.isError && !paymentQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Paiement" back />
        <ErrorState message={errorMessage(paymentQuery.error)} onRetry={() => paymentQuery.refetch()} />
      </Screen>
    );
  }
  const payment = paymentQuery.data?.payment;
  if (!payment) return null;
  const display = paymentStatus(payment.status);
  const isPending = ['CREATED', 'INITIATED', 'PENDING'].includes(payment.status);
  const isSuccess = payment.status === 'SUCCEEDED';
  const isFailed = ['FAILED', 'EXPIRED'].includes(payment.status);

  const onVerify = async () => {
    setError(null);
    try {
      await verify.mutateAsync();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen refreshControl={<RefreshControl refreshing={paymentQuery.isRefetching} onRefresh={() => { void paymentQuery.refetch(); }} />}>
      <Header title="Paiement" subtitle={payment.groupName ?? undefined} back />
      <ErrorBanner message={error} />

      <Card style={{ alignItems: 'center' }}>
        <View style={[styles.statusIcon, { backgroundColor: isSuccess ? colors.successLight : isFailed ? colors.dangerLight : colors.warningLight }]}>
          <Ionicons
            name={isSuccess ? 'checkmark-circle' : isFailed ? 'close-circle' : 'time'}
            size={34}
            color={isSuccess ? colors.success : isFailed ? colors.danger : colors.warning}
          />
        </View>
        <Text style={styles.amount}>{formatFcfa(payment.amount)}</Text>
        <Badge display={display} />
        <Text style={styles.meta}>Référence {payment.reference}</Text>
      </Card>

      {isPending ? (
        <InfoBanner
          message="Paiement en attente de confirmation. Ne paie pas une deuxième fois. Appuie sur « Vérifier le statut » après avoir validé sur ton téléphone."
          tone="warning"
        />
      ) : null}
      {isSuccess ? <InfoBanner message="Paiement confirmé par le prestataire. Tes cotisations sont à jour." tone="success" /> : null}
      {isFailed ? (
        <InfoBanner
          message={
            payment.status === 'EXPIRED'
              ? 'La demande de paiement a expiré. Aucun montant n’a été confirmé. Tu peux réessayer.'
              : 'Le paiement n’a pas abouti. Aucun montant n’a été confirmé. Tu peux réessayer.'
          }
          tone="warning"
        />
      ) : null}

      {isPending ? (
        <Button title="Vérifier le statut" icon="refresh" onPress={onVerify} loading={verify.isPending} style={{ marginBottom: spacing.md }} />
      ) : null}
      {isFailed ? (
        <Button title="Réessayer depuis le groupe" variant="outline" onPress={() => router.replace('/(tabs)/groups')} style={{ marginBottom: spacing.md }} />
      ) : null}

      <Card>
        <Text style={styles.cardTitle}>Détails</Text>
        <KeyValue label="Statut" value={display.label} strong />
        <KeyValue label="Groupe" value={payment.groupName ?? '—'} />
        <KeyValue label="Opérateur" value={operatorLabel(payment.operator)} />
        <KeyValue label="Numéro débité" value={payment.phoneMasked} />
        <KeyValue label="Date de création" value={formatDateTime(payment.createdAt)} />
        <KeyValue label="Montant cotisation" value={formatFcfa(payment.amount)} />
        <KeyValue label="Frais opérateur" value={formatFcfa(payment.providerFee)} />
        <KeyValue label="Commission LIKELEMBA+" value={formatFcfa(payment.platformFee)} />
        <KeyValue label="Total débité" value={formatFcfa(payment.totalDebited)} strong />
        {payment.failureReason ? <KeyValue label="Motif d’échec" value={payment.failureReason} /> : null}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Cotisations couvertes</Text>
        {payment.items.map((item, index) => (
          <View key={`${item.contributionId}-${index}`} style={styles.itemRow}>
            <Text style={styles.itemLabel}>
              Tour {item.periodNumber} • tête n°{item.headNumber} • échéance {formatDate(item.dueDate)}
            </Text>
            <Text style={styles.itemAmount}>{formatFcfa(item.amount)}</Text>
          </View>
        ))}
      </Card>

      {isSuccess ? (
        <Card style={{ backgroundColor: colors.primaryLight, borderColor: colors.primaryLight }}>
          <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Reçu</Text>
          <KeyValue label="Application" value={payment.receipt.application} />
          <KeyValue label="Référence" value={payment.receipt.reference} />
          {payment.receipt.providerReference ? <KeyValue label="Référence prestataire" value={payment.receipt.providerReference} /> : null}
          <KeyValue label="Date" value={formatDateTime(payment.receipt.date)} />
          <KeyValue label="Montant confirmé" value={formatFcfa(payment.receipt.amount)} strong />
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
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: 6 },
  itemLabel: { ...typography.caption, color: colors.textSecondary, flex: 1 },
  itemAmount: { ...typography.captionStrong, color: colors.text },
});
