import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, Chip, ErrorBanner, TextField } from '@/components/ui';
import { useCreateComplaint, useGroups } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { COMPLAINT_CATEGORIES } from '@/utils/status';
import { useT } from '@/i18n';

export default function NewComplaintScreen() {
  const t = useT();
  const router = useRouter();
  const create = useCreateComplaint();
  const groups = useGroups();
  const [category, setCategory] = useState('PAYMENT_NOT_RECOGNIZED');
  const [description, setDescription] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (description.trim().length < 10) {
      setError(t('newComplaintErrDesc'));
      return;
    }
    try {
      await create.mutateAsync({
        category,
        description: description.trim(),
        groupId: groupId ?? undefined,
      });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const groupList = groups.data?.groups ?? [];

  return (
    <Screen
      header={<Header title={t('newComplaintHeader')} back />}
      footer={
        <Button
          title={t('newComplaintSubmit')}
          onPress={submit}
          loading={create.isPending}
          disabled={description.trim().length < 10}
        />
      }
    >
      <ErrorBanner message={error} />
      <Text style={styles.label}>{t('newComplaintCategory')}</Text>
      <View style={styles.optionsRow}>
        {COMPLAINT_CATEGORIES.map((c) => (
          <Chip
            key={c.value}
            label={t(c.labelKey)}
            active={category === c.value}
            onPress={() => setCategory(c.value)}
          />
        ))}
      </View>

      {groupList.length > 0 ? (
        <>
          <Text style={styles.label}>{t('newComplaintGroupOptional')}</Text>
          <View style={styles.optionsRow}>
            {groupList.map((g) => (
              <Chip
                key={g.id}
                label={g.name}
                active={groupId === g.id}
                onPress={() => setGroupId(groupId === g.id ? null : g.id)}
              />
            ))}
          </View>
        </>
      ) : null}

      <Card>
        <TextField
          label={t('newComplaintDescLabel')}
          placeholder={t('newComplaintDescPlaceholder')}
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={2000}
          hint={t('newComplaintCharHint', { count: description.trim().length })}
        />
        <Text style={styles.small}>
          {t('newComplaintNote')}
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { ...typography.label, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.xs },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  small: { ...typography.small, color: colors.textMuted, marginTop: spacing.xs },
});
