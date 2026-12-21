import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, TextField } from '@/components/ui';
import { useCreateComplaint, useGroups } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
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

  return (
    <Screen>
      <Header title="Nouvelle réclamation" back />
      <ErrorBanner message={error} />
      <Text style={styles.label}>Catégorie</Text>
      <View style={styles.optionsRow}>
        {COMPLAINT_CATEGORIES.map((c) => {
          const active = category === c.value;
          return (
            <Pressable key={c.value} onPress={() => setCategory(c.value)} style={[styles.option, active && styles.optionActive]}>
              <Text style={[styles.optionText, active && { color: colors.white }]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Groupe concerné (optionnel)</Text>
      <View style={styles.optionsRow}>
        {(groups.data?.groups ?? []).map((g) => {
          const active = groupId === g.id;
          return (
            <Pressable key={g.id} onPress={() => setGroupId(active ? null : g.id)} style={[styles.option, active && styles.optionActive]}>
              <Text style={[styles.optionText, active && { color: colors.white }]}>{g.name}</Text>
            </Pressable>
          );
        })}
      </View>

      <Card>
        <TextField
          label="Description du problème"
          placeholder="Explique ce qui s’est passé : montant, date, référence de paiement si tu l’as…"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={2000}
          hint={`${description.trim().length}/2000 caractères`}
        />
        <Button title="Envoyer la réclamation" onPress={submit} loading={create.isPending} disabled={description.trim().length < 10} />
        <Text style={styles.small}>
          Une réclamation crée une référence de suivi. Elle ne remplace pas une contestation auprès de ton opérateur Mobile Money.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  label: { ...typography.label, color: colors.text, marginBottom: spacing.sm, marginTop: spacing.xs },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md },
  option: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  optionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionText: { ...typography.captionStrong, color: colors.textSecondary },
  small: { ...typography.small, color: colors.textMuted, marginTop: spacing.sm },
});
