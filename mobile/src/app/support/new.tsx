import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, Chip, ErrorBanner, TextField } from '@/components/ui';
import { useCreateComplaint, useGroups } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { COMPLAINT_CATEGORIES } from '@/utils/status';

export default function NewComplaintScreen() {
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
      setError('Décris le problème en quelques mots (10 caractères minimum).');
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
      header={<Header title="Nouvelle réclamation" back />}
      footer={
        <Button
          title="Envoyer la réclamation"
          onPress={submit}
          loading={create.isPending}
          disabled={description.trim().length < 10}
        />
      }
    >
      <ErrorBanner message={error} />
      <Text style={styles.label}>Catégorie</Text>
      <View style={styles.optionsRow}>
        {COMPLAINT_CATEGORIES.map((c) => (
          <Chip
            key={c.value}
            label={c.label}
            active={category === c.value}
            onPress={() => setCategory(c.value)}
          />
        ))}
      </View>

      {groupList.length > 0 ? (
        <>
          <Text style={styles.label}>Groupe concerné (optionnel)</Text>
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
          label="Description du problème"
          placeholder="Explique ce qui s’est passé : montant, date, référence de paiement si tu l’as…"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={2000}
          hint={`${description.trim().length}/2000 caractères (10 minimum)`}
        />
        <Text style={styles.small}>
          Une référence de suivi est créée automatiquement. Elle ne remplace pas une contestation auprès de ton opérateur Mobile Money.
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
