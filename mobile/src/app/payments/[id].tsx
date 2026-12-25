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
      <Screen scroll={false} header={<Header title="Paiement" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (paymentQuery.isError && !paymentQuery.data) {
    return (
      <Screen scroll={false} header={<Header title="Paiement" back />}>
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
    <Screen
      header={<Header title="Paiement" subtitle={payment.groupName ?? undefined} back />}
      refreshControl={
        <RefreshControl
          refreshing={paymentQuery.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void paymentQuery.refetch();
          }}
        />
      }
      footer={
        isPending ? (
          <Button title="Vérifier le statut" icon="refresh" onPress={onVerify} loading={verify.isPending} />
        ) : isFailed ? (
          <Button title="Retourner aux groupes" variant="outline" onPress={() => router.replace('/(tabs)/groups')} />
        ) : undefined
      }
    >
      <ErrorBanner message={error} />

      <Card style={styles.summaryCard}>
        <View
          style={[
            styles.statusIcon,
            { backgroundColor: isSuccess ? colors.successLight : isFailed ? colors.dangerLight : colors.warningLight },
          ]}
        >
          <Ionicons
            name={isSuccess ? 'checkmark-circle' : isFailed ? 'close-circle' : 'time'}
            size={32}
            color={isSuccess ? colors.success : isFailed ? colors.danger : colors.warning}
          />
        </View>
        <Text style={styles.amount}>{formatFcfa(payment.amount)}</Text>
        <Badge display={display} />
        <Text style={styles.meta}>Référence {payment.reference}</Text>
      </Card>

      {isPending ? (
        <InfoBanner
          message="Paiement en attente de confirmation. Ne paie pas une deuxième fois. Vérifie le statut après avoir validé sur ton téléphone."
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

      <Card>
        <Text style={styles.cardTitle}>Détails</Text>
        <KeyValue label="Statut" value={display.label} strong />
        <KeyValue label="Groupe" value={payment.groupName ?? '—'} />
        <KeyValue label="Opérateur" value={operatorLabel(payment.operator)} />
        <KeyValue label="Numéro débité" value={payment.phoneMasked} tabular />
        <KeyValue label="Date" value={formatDateTime(payment.createdAt)} tabular />
        <KeyValue label="Cotisation" value={formatFcfa(payment.amount)} tabular />
        <KeyValue label="Frais opérateur" value={formatFcfa(payment.providerFee)} tabular />
        <KeyValue label="Commission LIKELEMBA+" value={formatFcfa(payment.platformFee)} tabular />
        <View style={styles.divider} />
        <KeyValue label="Total débité" value={formatFcfa(payment.totalDebited)} strong tabular />
        {payment.failureReason ? <KeyValue label="Motif d’échec" value={payment.failureReason} /> : null}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>Cotisations couvertes</Text>
        {payment.items.map((item, index) => (
          <View key={`${item.contributionId}-${index}`} style={[styles.itemRow, index > 0 && styles.itemBorder]}>
            <Text style={styles.itemLabel}>
              Tour {item.periodNumber} — tête n°{item.headNumber} — {formatDate(item.dueDate)}
            </Text>
            <Text style={styles.itemAmount}>{formatFcfa(item.amount)}</Text>
          </View>
        ))}
      </Card>

      {isSuccess ? (
        <Card variant="tinted">
          <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>Reçu de paiement</Text>
          <KeyValue label="Application" value={payment.receipt.application} />
          <KeyValue label="Référence" value={payment.receipt.reference} tabular />
          {payment.receipt.providerReference ? (
            <KeyValue label="Référence prestataire" value={payment.receipt.providerReference} tabular />
          ) : null}
          <KeyValue label="Date" value={formatDateTime(payment.receipt.date)} tabular />
          <KeyValue label="Montant confirmé" value={formatFcfa(payment.receipt.amount)} strong tabular />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: { alignItems: 'center', paddingVertical: spacing.xl },
  statusIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  amount: { ...typography.amountLg, color: colors.text, marginBottom: spacing.xs },
  meta: { ...typography.small, ...typography.tabular, color: colors.textSecondary, marginTop: spacing.xs },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm, paddingVertical: 8 },
  itemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.divider },
  itemLabel: { ...typography.caption, color: colors.textSecondary, flex: 1 },
  itemAmount: { ...typography.captionStrong, ...typography.tabular, color: colors.text },
});
