import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, InfoBanner, KeyValue, LoadingState, TextField } from '@/components/ui';
import { useInitiatePayment, usePaymentMethods, useQuote } from '@/services/queries';
import { ApiError, errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import type { Operator } from '@/types/api';
import { formatFcfa, operatorLabel } from '@/utils/format';
import { detectOperator, normalizePhone } from '@/utils/phone';
import { useT } from '@/i18n';

const OPERATORS: Operator[] = ['MTN_MOMO', 'AIRTEL_MONEY'];

export default function CheckoutScreen() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ contributionIds?: string; groupId?: string }>();
  const contributionIds = useMemo(
    () => String(params.contributionIds ?? '').split(',').map((s) => s.trim()).filter(Boolean),
    [params.contributionIds],
  );
  const groupId = params.groupId ? String(params.groupId) : undefined;

  const methodsQuery = usePaymentMethods();
  const initiate = useInitiatePayment();
  const [operator, setOperator] = useState<Operator>('MTN_MOMO');
  const [phone, setPhone] = useState('');
  const [selectedMethodId, setSelectedMethodId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quote = useQuote(contributionIds, operator, contributionIds.length > 0);
  const verifiedMethods = (methodsQuery.data?.paymentMethods ?? []).filter((m) => m.verified && m.operator === operator);

  if (contributionIds.length === 0) {
    return (
      <Screen scroll={false} header={<Header title={t('paymentTitle')} back />}>
        <ErrorBanner message={t('checkoutNoContribution')} />
      </Screen>
    );
  }

  const submit = async () => {
    setError(null);
    let payloadPhone: string | undefined;
    if (!selectedMethodId) {
      if (!phone.trim()) {
        setError(t('checkoutErrPhone'));
        return;
      }
      try {
        payloadPhone = normalizePhone(phone, 'CG');
      } catch (e) {
        setError(errorMessage(e));
        return;
      }
    }
    try {
      const res = await initiate.mutateAsync({
        contributionIds,
        operator,
        phone: payloadPhone,
        methodId: selectedMethodId ?? undefined,
      });
      router.replace({ pathname: '/payments/[id]', params: { id: res.payment.id, groupId: groupId ?? res.payment.groupId } });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PAYMENT_ALREADY_PENDING') {
        const paymentId = (e.details as { paymentId?: string } | undefined)?.paymentId;
        if (paymentId) {
          router.replace({ pathname: '/payments/[id]', params: { id: paymentId } });
          return;
        }
      }
      setError(errorMessage(e));
    }
  };

  const q = quote.data?.quote;

  return (
    <Screen
      header={<Header title={t('checkoutHeader')} subtitle={q?.groupName ?? undefined} back />}
      footer={
        <View>
          <Button
            title={q ? t('checkoutPayAmount', { amount: formatFcfa(q.totalDebited) }) : t('pay')}
            icon="card-outline"
            onPress={submit}
            loading={initiate.isPending}
            disabled={!q || quote.isLoading}
          />
          <Text style={styles.footerNote}>
            {t('checkoutFooterNote', { operator: operatorLabel(operator) })}
          </Text>
        </View>
      }
    >
      <ErrorBanner message={error} />
      <InfoBanner
        message={t('checkoutInfo')}
        tone="info"
      />

      <Card>
        <Text style={styles.cardTitle}>{t('checkoutSummary')}</Text>
        {quote.isLoading ? (
          <LoadingState label={t('checkoutCalc')} />
        ) : quote.isError ? (
          <ErrorBanner message={errorMessage(quote.error)} />
        ) : q ? (
          <>
            <KeyValue
              label={t('checkoutContributionHeads', {
                heads: t(q.headsCount > 1 ? 'headPlural' : 'headSingular', { count: q.headsCount }),
              })}
              value={formatFcfa(q.amount)}
              strong
              tabular
            />
            <KeyValue label={t('paymentProviderFee')} value={formatFcfa(q.providerFee)} tabular />
            <KeyValue label={t('paymentCommission')} value={q.commissionEnabled ? formatFcfa(q.platformFee) : t('checkoutFeeDisabled')} tabular />
            <View style={styles.divider} />
            <KeyValue label={t('checkoutTotal')} value={formatFcfa(q.totalDebited)} strong tabular />
          </>
        ) : null}
      </Card>

      <Card>
        <Text style={styles.cardTitle}>{t('checkoutOperatorTitle')}</Text>
        <View style={styles.operatorRow}>
          {OPERATORS.map((op) => {
            const active = operator === op;
            return (
              <Pressable
                key={op}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  setOperator(op);
                  setSelectedMethodId(null);
                }}
                style={({ pressed }) => [styles.operatorCard, active && styles.operatorCardActive, pressed && { opacity: 0.85 }]}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={active ? colors.primary : colors.textMuted}
                />
                <Text style={[styles.operatorText, active && styles.operatorTextActive]} numberOfLines={1}>
                  {operatorLabel(op)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.cardTitle, { marginTop: spacing.lg }]}>{t('checkoutDebitTitle')}</Text>
        {verifiedMethods.length > 0 ? (
          <View style={styles.methodsWrap}>
            {verifiedMethods.map((m) => {
              const active = selectedMethodId === m.id;
              return (
                <Pressable
                  key={m.id}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: active }}
                  onPress={() => setSelectedMethodId(active ? null : m.id)}
                  style={[styles.methodRow, active && styles.methodRowActive]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.methodPhone}>{m.phone}</Text>
                    <Text style={styles.methodMeta}>
                      {t('checkoutVerified')}{m.isDefault ? t('checkoutDefault') : ''}
                    </Text>
                  </View>
                  <Ionicons
                    name={active ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={active ? colors.primary : colors.textMuted}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!selectedMethodId ? (
          <TextField
            placeholder="06 123 45 67"
            keyboardType="phone-pad"
            prefix={<Text style={styles.prefix}>+242</Text>}
            value={phone}
            onChangeText={(v: string) => {
              setPhone(v);
              try {
                const op = detectOperator(normalizePhone(v, 'CG'));
                if (op && op !== operator && v.replace(/\D/g, '').length >= 8) setOperator(op);
              } catch {
                // ignore while typing
              }
            }}
            hint={t('checkoutPhoneHint')}
            editable={!initiate.isPending}
          />
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  operatorRow: { gap: spacing.sm },
  operatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  operatorCardActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  operatorText: { ...typography.bodyStrong, color: colors.textSecondary, flex: 1 },
  operatorTextActive: { color: colors.primaryDark },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.sm },
  methodsWrap: { gap: spacing.sm, marginBottom: spacing.md },
  methodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  methodRowActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  methodPhone: { ...typography.bodyStrong, ...typography.tabular, color: colors.text },
  methodMeta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  prefix: { ...typography.bodyStrong, ...typography.tabular, color: colors.textSecondary },
  footerNote: { ...typography.small, color: colors.textMuted, marginTop: spacing.xs, textAlign: 'center' },
});
