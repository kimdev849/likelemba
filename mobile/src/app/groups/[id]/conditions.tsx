import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, Chip, ErrorBanner, InfoBanner, LoadingState, TextField } from '@/components/ui';
import { useGroup, useUpdateGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import type { Frequency } from '@/types/api';
import { addDays, formatFcfa, frequencyLabel, todayDateString } from '@/utils/format';
import { useT } from '@/i18n';

const FREQUENCIES: Frequency[] = ['DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY'];
const DATE_PRESETS = [1, 7, 14, 30];

export default function ConditionsScreen() {
  const t = useT();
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
      <Screen scroll={false} header={<Header title={t('conditionsTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }

  const submit = async () => {
    setError(null);
    const value = Number(amount.replace(/\s/g, ''));
    if (!Number.isInteger(value) || value <= 0) {
      setError(t('conditionsErrAmount'));
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      setError(t('conditionsErrDate'));
      return;
    }
    if (startDate < todayDateString()) {
      setError(t('conditionsErrPast'));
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

  const locked = Boolean(cycle && cycle.status !== 'DRAFT');

  return (
    <Screen
      header={<Header title={t('conditionsHeader')} subtitle={groupQuery.data?.group.name} back />}
      footer={
        !locked ? (
          <Button title={t('conditionsSave')} onPress={submit} loading={update.isPending} />
        ) : undefined
      }
    >
      <Text style={styles.help}>
        {t('conditionsHelp')}
      </Text>
      {locked ? (
        <InfoBanner message={t('conditionsLocked')} tone="warning" />
      ) : null}
      <ErrorBanner message={error} />

      <Card>
        <TextField
          label={t('conditionsAmountLabel')}
          placeholder="10000"
          keyboardType="number-pad"
          value={amount}
          onChangeText={(v: string) => setAmount(v.replace(/[^\d]/g, ''))}
          hint={amount ? formatFcfa(Number(amount || 0)) : t('conditionsAmountHint')}
          editable={!locked}
        />

        <Text style={styles.label}>{t('conditionsFreqLabel')}</Text>
        <View style={styles.optionsRow}>
          {FREQUENCIES.map((f) => (
            <Chip
              key={f}
              label={frequencyLabel(f)}
              active={frequency === f}
              disabled={locked}
              onPress={() => setFrequency(f)}
            />
          ))}
        </View>

        <TextField
          label={t('conditionsStartLabel')}
          placeholder={t('conditionsStartPlaceholder')}
          value={startDate}
          onChangeText={setStartDate}
          editable={!locked}
          hint={t('conditionsStartHint')}
        />
        <View style={styles.optionsRow}>
          {DATE_PRESETS.map((d) => {
            const target = addDays(todayDateString(), d);
            return (
              <Chip
                key={d}
                label={t('conditionsDaysPlus', { days: d })}
                active={startDate === target}
                disabled={locked}
                onPress={() => setStartDate(target)}
              />
            );
          })}
        </View>

        <TextField
          label={t('conditionsLateLabel')}
          placeholder={t('conditionsLatePlaceholder')}
          value={lateRule}
          onChangeText={setLateRule}
          multiline
          maxLength={500}
          editable={!locked}
          hint={t('conditionsLateHint')}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.md },
  label: { ...typography.label, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.xs },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
});
