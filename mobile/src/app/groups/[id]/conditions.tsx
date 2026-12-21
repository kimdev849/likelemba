import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, LoadingState, TextField } from '@/components/ui';
import { useGroup, useUpdateGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import type { Frequency } from '@/types/api';
import { addDays, formatFcfa, frequencyLabel, todayDateString } from '@/utils/format';

const FREQUENCIES: Frequency[] = ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];

export default function ConditionsScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const update = useUpdateGroup(groupId);

  const cycle = groupQuery.data?.cycle ?? null;
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('WEEKLY');
  const [startDate, setStartDate] = useState(addDays(todayDateString(), 7));
  const [lateRule, setLateRule] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    if (initialized || !groupQuery.data) return;
    if (groupQuery.data.cycle) {
      setAmount(String(groupQuery.data.cycle.amountPerHead));
      setFrequency(groupQuery.data.cycle.frequency);
      setStartDate(groupQuery.data.cycle.startDate ?? addDays(todayDateString(), 7));
      setLateRule(groupQuery.data.cycle.lateRule ?? '');
    }
    setInitialized(true);
  }, [groupQuery.data, initialized]);

  if (groupQuery.isLoading && !groupQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Conditions" back />
        <LoadingState />
      </Screen>
    );
  }

  const submit = async () => {
    setError(null);
    const value = Number(amount.replace(/\s/g, ''));
    if (!Number.isInteger(value) || value <= 0) {
      setError('Le montant par tête doit être un nombre entier positif (en FCFA).');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setError('La date de début doit être au format AAAA-MM-JJ (ex. 2026-12-31).');
      return;
    }
    if (startDate < todayDateString()) {
      setError('La date de début ne peut pas être dans le passé.');
      return;
    }
    try {
      await update.mutateAsync({
        contributionAmountPerHead: value,
        frequency,
        startDate,
        lateRule: lateRule.trim() ? lateRule.trim() : null,
      });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const locked = cycle && cycle.status !== 'DRAFT';

  return (
    <Screen>
      <Header title="Conditions du cycle" subtitle={groupQuery.data?.group.name} back />
      <Text style={styles.help}>
        Chaque tête cotise le montant indiqué à chaque échéance. Le nombre de tours est égal au nombre total de têtes.
      </Text>
      {locked ? (
        <ErrorBanner message="Les conditions sont verrouillées : le cycle a déjà été proposé aux membres." />
      ) : null}
      <ErrorBanner message={error} />
      <TextField
        label="Montant par tête (FCFA)"
        placeholder="10000"
        keyboardType="number-pad"
        value={amount}
        onChangeText={(v) => setAmount(v.replace(/[^\d]/g, ''))}
        hint={amount ? formatFcfa(Number(amount || 0)) : 'Montant entier, sans décimales'}
        editable={!locked}
      />
      <Text style={styles.label}>Fréquence des cotisations</Text>
      <View style={styles.optionsRow}>
        {FREQUENCIES.map((f) => {
          const active = frequency === f;
          return (
            <Pressable
              key={f}
              disabled={Boolean(locked)}
              onPress={() => setFrequency(f)}
              style={[styles.option, active && styles.optionActive, locked && { opacity: 0.6 }]}
            >
              <Text style={[styles.optionText, active && { color: colors.white }]}>{frequencyLabel(f)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.label}>Date de début</Text>
      <TextField
        placeholder="AAAA-MM-JJ"
        value={startDate}
        onChangeText={setStartDate}
        editable={!locked}
        hint="Format AAAA-MM-JJ. La date doit être aujourd’hui ou plus tard."
      />
      <View style={styles.quickRow}>
        {[1, 7, 14, 30].map((d) => (
          <Pressable
            key={d}
            disabled={Boolean(locked)}
            onPress={() => setStartDate(addDays(todayDateString(), d))}
            style={styles.quickChip}
          >
            <Text style={styles.quickText}>+{d} jour{d > 1 ? 's' : ''}</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        label="Règle de retard (optionnel)"
        placeholder="Ex. aucune pénalité ; rappel le jour J et relance par le responsable"
        value={lateRule}
        onChangeText={setLateRule}
        multiline
        maxLength={500}
        editable={!locked}
        hint="Définie par le groupe. LIKELEMBA+ n’applique aucune pénalité automatique."
      />
      {!locked ? <Button title="Enregistrer les conditions" onPress={submit} loading={update.isPending} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.md },
  label: { ...typography.label, color: colors.text, marginBottom: 6, marginTop: spacing.xs },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  option: { paddingHorizontal: spacing.md, paddingVertical: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { ...typography.captionStrong, color: colors.textSecondary },
  quickRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
  quickChip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.primaryLight },
  quickText: { ...typography.small, color: colors.primaryDark, fontWeight: '600' },
});
