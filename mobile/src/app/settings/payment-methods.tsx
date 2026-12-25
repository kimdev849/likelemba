import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ConfirmDialog, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle, TextField } from '@/components/ui';
import {
  useCreatePaymentMethod,
  useDeletePaymentMethod,
  usePaymentMethods,
  useUpdatePaymentMethod,
  useVerifyPaymentMethod,
} from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import type { Operator } from '@/types/api';
import { formatDate, operatorLabel } from '@/utils/format';
import { normalizePhone } from '@/utils/phone';

export default function PaymentMethodsScreen() {
  const query = usePaymentMethods();
  const create = useCreatePaymentMethod();
  const verify = useVerifyPaymentMethod();
  const update = useUpdatePaymentMethod();
  const remove = useDeletePaymentMethod();

  const [operator, setOperator] = useState<Operator>('MTN_MOMO');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState<{ methodId: string; phone: string; devCode?: string } | null>(null);
  const [code, setCode] = useState('');
  const [confirmRemove, setConfirmRemove] = useState<{ methodId: string; label: string } | null>(null);

  const startAdd = async () => {
    setError(null);
    setInfo(null);
    let normalized: string;
    try {
      normalized = normalizePhone(phone, 'CG');
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    try {
      const res = await create.mutateAsync({ operator, phone: normalized });
      if (res.verificationRequired) {
        setPendingVerification({ methodId: res.paymentMethod.id, phone: normalized, devCode: res.devCode });
        setInfo('Un code de vérification a été envoyé au numéro. Entre-le pour activer ce moyen de paiement.');
      } else {
        setInfo('Ce numéro est déjà enregistré.');
      }
      setPhone('');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const confirmVerify = async (methodId: string) => {
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Le code doit contenir 6 chiffres.');
      return;
    }
    try {
      await verify.mutateAsync({ methodId, code: code.trim() });
      setPendingVerification(null);
      setCode('');
      setInfo('Numéro vérifié. Tu peux l’utiliser pour payer et recevoir tes cagnottes.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onSetDefault = async (methodId: string) => {
    setError(null);
    try {
      await update.mutateAsync({ methodId, isDefault: true });
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const onRemove = (methodId: string, label: string) => setConfirmRemove({ methodId, label });

  const confirmRemoveMethod = async () => {
    if (!confirmRemove) return;
    setError(null);
    try {
      await remove.mutateAsync(confirmRemove.methodId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setConfirmRemove(null);
    }
  };

  const onReverify = async (methodId: string) => {
    setError(null);
    try {
      const res = await update.mutateAsync({ methodId });
      if (res.verificationRequired) {
        setPendingVerification({ methodId, phone: res.paymentMethod.phone, devCode: res.devCode });
        setInfo('Un nouveau code de vérification a été envoyé.');
      }
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (query.isLoading && !query.data) {
    return (
      <Screen scroll={false} header={<Header title="Moyens de paiement" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Screen scroll={false} header={<Header title="Moyens de paiement" back />}>
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      </Screen>
    );
  }
  const methods = query.data?.paymentMethods ?? [];

  return (
    <Screen header={<Header title="Moyens de paiement" subtitle="Numéros Mobile Money vérifiés" back />}>
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      <InfoBanner
        message="Un numéro doit être vérifié par code SMS avant de payer ou de recevoir une cagnotte."
        tone="info"
      />

      <SectionTitle>Mes numéros</SectionTitle>
      {methods.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="card-outline" title="Aucun numéro" message="Ajoute ton numéro MTN Mobile Money ou Airtel Money." />
        </Card>
      ) : (
        methods.map((m) => (
          <Card key={m.id}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.phone}>{m.phone}</Text>
                <Text style={styles.meta}>
                  {operatorLabel(m.operator)} — ajouté le {formatDate(m.createdAt)}
                  {m.isDefault ? ' — par défaut' : ''}
                </Text>
              </View>
              <Badge display={m.verified ? { label: 'Vérifié', tone: 'success' } : { label: 'Non vérifié', tone: 'warning' }} small />
            </View>
            {pendingVerification?.methodId === m.id ? (
              <View style={{ marginTop: spacing.md }}>
                {pendingVerification.devCode ? (
                  <InfoBanner message={`Mode développement : code de test ${pendingVerification.devCode}`} tone="info" />
                ) : null}
                <TextField
                  placeholder="Code à 6 chiffres"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={(v: string) => setCode(v.replace(/\D/g, ''))}
                />
                <Button title="Vérifier ce numéro" onPress={() => confirmVerify(m.id)} loading={verify.isPending} />
              </View>
            ) : (
              <View style={styles.actionsRow}>
                {!m.verified ? (
                  <Button title="Renvoyer un code" size="sm" variant="secondary" onPress={() => onReverify(m.id)} loading={update.isPending} />
                ) : null}
                {m.verified && !m.isDefault ? (
                  <Button title="Par défaut" size="sm" variant="outline" onPress={() => onSetDefault(m.id)} loading={update.isPending} />
                ) : null}
                <Button title="Supprimer" size="sm" variant="danger" onPress={() => onRemove(m.id, m.phone)} />
              </View>
            )}
          </Card>
        ))
      )}

      <SectionTitle>Ajouter un numéro</SectionTitle>
      <Card>
        <View style={styles.operatorRow}>
          {(['MTN_MOMO', 'AIRTEL_MONEY'] as Operator[]).map((op) => {
            const active = operator === op;
            return (
              <Pressable
                key={op}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                onPress={() => setOperator(op)}
                style={[styles.operatorCard, active && styles.operatorCardActive]}
              >
                <Ionicons
                  name={active ? 'radio-button-on' : 'radio-button-off'}
                  size={18}
                  color={active ? colors.primary : colors.textMuted}
                />
                <Text style={[styles.operatorText, active && { color: colors.primaryDark }]} numberOfLines={1}>
                  {operatorLabel(op)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ height: spacing.md }} />
        <TextField
          label="Numéro Mobile Money"
          placeholder="06 123 45 67"
          keyboardType="phone-pad"
          prefix={<Text style={styles.prefix}>+242</Text>}
          value={phone}
          onChangeText={setPhone}
          hint="Congo (+242) par défaut"
        />
        <Button title="Ajouter et vérifier" icon="add" onPress={startAdd} loading={create.isPending} disabled={phone.trim().length < 6} />
      </Card>

      <ConfirmDialog
        visible={Boolean(confirmRemove)}
        title="Supprimer le numéro"
        message={confirmRemove ? `Supprimer ${confirmRemove.label} ?` : ''}
        confirmLabel="Supprimer"
        destructive
        loading={remove.isPending}
        onCancel={() => setConfirmRemove(null)}
        onConfirm={() => void confirmRemoveMethod()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  phone: { ...typography.subheading, ...typography.tabular, color: colors.text },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' },
  operatorRow: { gap: spacing.sm },
  operatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  operatorCardActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  operatorText: { ...typography.bodyStrong, color: colors.textSecondary, flex: 1 },
  prefix: { ...typography.bodyStrong, ...typography.tabular, color: colors.textSecondary },
});
