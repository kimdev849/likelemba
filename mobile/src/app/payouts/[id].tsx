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
import { useT } from '@/i18n';

export default function PayoutDetailScreen() {
  const t = useT();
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
      <Screen scroll={false} header={<Header title={t('payoutTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (payoutQuery.isError && !payoutQuery.data) {
    return (
      <Screen scroll={false} header={<Header title={t('payoutTitle')} back />}>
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
    <Screen
      header={<Header title={t('payoutHeader')} subtitle={payout.groupName ?? undefined} back />}
      refreshControl={
        <RefreshControl
          refreshing={payoutQuery.isRefetching}
          tintColor={colors.primary}
          colors={[colors.primary]}
          onRefresh={() => {
            void payoutQuery.refetch();
          }}
        />
      }
      footer={
        canRequest && methods.length > 0 ? (
          <Button
            title={payout.status === 'CREATED' ? t('payoutRequest') : t('payoutRetry')}
            icon="arrow-down-circle-outline"
            onPress={onInitiate}
            loading={initiate.isPending}
          />
        ) : isPending ? (
          <Button title={t('payoutVerifyStatus')} icon="refresh" onPress={onVerify} loading={verify.isPending} />
        ) : undefined
      }
    >
      <ErrorBanner message={error} />

      <Card style={styles.summaryCard}>
        <View style={[styles.statusIcon, { backgroundColor: payout.status === 'SUCCEEDED' ? colors.successLight : colors.primaryLight }]}>
          <Ionicons
            name={payout.status === 'SUCCEEDED' ? 'checkmark-circle' : 'wallet-outline'}
            size={30}
            color={payout.status === 'SUCCEEDED' ? colors.success : colors.primary}
          />
        </View>
        <Text style={styles.amount}>{formatFcfa(payout.amount)}</Text>
        <Badge display={display} />
        <Text style={styles.meta}>
          {payout.groupName ?? t('groupFallback')} — {t('payoutTurnLabel')} {payout.turnNumber ?? '—'}
        </Text>
      </Card>

      {payout.status === 'SUCCEEDED' ? <InfoBanner message={t('payoutConfirmed')} tone="success" /> : null}
      {isPending ? (
        <InfoBanner
          message={t('payoutPending')}
          tone="warning"
        />
      ) : null}
      {payout.status === 'CREATED' && methods.length === 0 ? (
        <InfoBanner
          message={t('payoutNoMethod')}
          tone="warning"
        />
      ) : null}

      {canRequest && methods.length > 0 ? (
        <Card>
          <Text style={styles.cardTitle}>{t('payoutReceiveOn')}</Text>
          {methods.map((m) => {
            const active = chosenMethod === m.id;
            return (
              <Pressable
                key={m.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setSelectedMethodId(m.id)}
                style={[styles.methodRow, active && styles.methodRowActive]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.methodPhone}>{m.phone}</Text>
                  <Text style={styles.methodMeta}>
                    {operatorLabel(m.operator)}
                    {m.isDefault ? t('payoutDefault') : ''}
                  </Text>
                </View>
                <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={20} color={active ? colors.primary : colors.textMuted} />
              </Pressable>
            );
          })}
          <Text style={styles.small}>
            {t('payoutNote')}
          </Text>
        </Card>
      ) : null}

      <Card>
        <Text style={styles.cardTitle}>{t('payoutDetails')}</Text>
        <KeyValue label={t('paymentStatus')} value={display.label} strong />
        <KeyValue label={t('payoutNetAmount')} value={formatFcfa(payout.amount)} strong tabular />
        <KeyValue label={t('payoutProviderFee')} value={formatFcfa(payout.providerFee)} tabular />
        <KeyValue label={t('payoutOperator')} value={payout.operator ? operatorLabel(payout.operator) : '—'} />
        <KeyValue label={t('payoutReceiveNumber')} value={payout.phoneMasked ?? '—'} tabular />
        <KeyValue label={t('payoutReference')} value={payout.reference} tabular />
        <KeyValue label={t('payoutCreatedAt')} value={formatDateTime(payout.createdAt)} tabular />
        <KeyValue label={t('payoutUpdatedAt')} value={formatDateTime(payout.updatedAt)} tabular />
        {payout.failureReason ? <KeyValue label={t('payoutFailureReason')} value={payout.failureReason} /> : null}
      </Card>

      {payout.status === 'SUCCEEDED' ? (
        <Card variant="tinted">
          <Text style={[styles.cardTitle, { color: colors.primaryDark }]}>{t('payoutReceiptTitle')}</Text>
          <KeyValue label={t('payoutApp')} value={payout.receipt.application} />
          <KeyValue label={t('payoutReference')} value={payout.receipt.reference} tabular />
          {payout.receipt.providerReference ? (
            <KeyValue label={t('payoutProviderRef')} value={payout.receipt.providerReference} tabular />
          ) : null}
          <KeyValue label={t('payoutTurnLabel')} value={String(payout.receipt.turnNumber ?? '—')} tabular />
          <KeyValue label={t('payoutPaidAmount')} value={formatFcfa(payout.receipt.amount)} strong tabular />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summaryCard: { alignItems: 'center', paddingVertical: spacing.xl },
  statusIcon: { width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  amount: { ...typography.amountLg, color: colors.text, marginBottom: spacing.xs },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  methodRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  methodPhone: { ...typography.bodyStrong, ...typography.tabular, color: colors.text },
  methodMeta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  small: { ...typography.small, color: colors.textMuted, marginTop: spacing.xs },
});
