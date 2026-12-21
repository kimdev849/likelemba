import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle, TextField } from '@/components/ui';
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

  const onRemove = (methodId: string, label: string) =>
    Alert.alert('Supprimer le numéro', `Supprimer ${label} ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          setError(null);
          try {
            await remove.mutateAsync(methodId);
          } catch (e) {
            setError(errorMessage(e));
          }
        },
      },
    ]);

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
      <Screen scroll={false}>
        <Header title="Moyens de paiement" back />
        <LoadingState />
      </Screen>
    );
  }
  if (query.isError && !query.data) {
    return (
      <Screen scroll={false}>
        <Header title="Moyens de paiement" back />
        <ErrorState message={errorMessage(query.error)} onRetry={() => query.refetch()} />
      </Screen>
    );
  }
  const methods = query.data?.paymentMethods ?? [];

  return (
    <Screen>
      <Header title="Moyens de paiement" subtitle="Numéros Mobile Money vérifiés" back />
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      <InfoBanner
        message="Un numéro doit être vérifié par code avant de payer ou de recevoir une cagnotte. Un numéro non vérifié n’est jamais utilisé par défaut."
        tone="info"
      />

      <SectionTitle>Mes numéros</SectionTitle>
      {methods.length === 0 ? (
        <Card>
          <EmptyState icon="card-outline" title="Aucun numéro" message="Ajoute ton numéro MTN Mobile Money ou Airtel Money." />
        </Card>
      ) : (
        methods.map((m) => (
          <Card key={m.id}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.phone}>{m.phone}</Text>
                <Text style={styles.meta}>
                  {operatorLabel(m.operator)} • ajouté le {formatDate(m.createdAt)}
                  {m.isDefault ? ' • par défaut' : ''}
                </Text>
              </View>
              <Badge display={m.verified ? { label: 'Vérifié', tone: 'success' } : { label: 'Non vérifié', tone: 'warning' }} small />
            </View>
            {pendingVerification?.methodId === m.id ? (
              <View style={{ marginTop: spacing.md }}>
                {pendingVerification.devCode ? <InfoBanner message={`Mode développement : code de test ${pendingVerification.devCode}`} tone="info" /> : null}
                <TextField
                  placeholder="Code à 6 chiffres"
                  keyboardType="number-pad"
                  maxLength={6}
                  value={code}
                  onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
                />
                <Button title="Vérifier ce numéro" onPress={() => confirmVerify(m.id)} loading={verify.isPending} />
              </View>
            ) : (
              <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' }}>
                {!m.verified ? (
                  <Button title="Renvoyer un code" size="sm" variant="secondary" onPress={() => onReverify(m.id)} loading={update.isPending} />
                ) : null}
                {m.verified && !m.isDefault ? (
                  <Button title="Définir par défaut" size="sm" variant="outline" onPress={() => onSetDefault(m.id)} loading={update.isPending} />
                ) : null}
                <Button title="Supprimer" size="sm" variant="danger" onPress={() => onRemove(m.id, m.phone)} />
              </View>
            )}
          </Card>
        ))
      )}

      <SectionTitle>Ajouter un numéro</SectionTitle>
      <Card>
        <View style={styles.rowWrap}>
          {(['MTN_MOMO', 'AIRTEL_MONEY'] as Operator[]).map((op) => {
            const active = operator === op;
            return (
              <Pressable key={op} onPress={() => setOperator(op)} style={[styles.option, active && styles.optionActive]}>
                <Text style={[styles.optionText, active && { color: colors.white }]}>{operatorLabel(op)}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={{ height: spacing.md }} />
        <TextField
          label="Numéro Mobile Money"
          placeholder="Ex. 06 123 45 67"
          keyboardType="phone-pad"
          value={phone}
          onChangeText={setPhone}
          hint="Congo (+242) par défaut"
        />
        <Button title="Ajouter et vérifier" icon="add" onPress={startAdd} loading={create.isPending} disabled={phone.trim().length < 6} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  phone: { ...typography.subheading, color: colors.text },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  rowWrap: { flexDirection: 'row', gap: spacing.sm },
  option: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { ...typography.captionStrong, color: colors.textSecondary },
});
