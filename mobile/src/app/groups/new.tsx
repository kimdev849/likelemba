import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, TextField } from '@/components/ui';
import { useCreateGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';

export default function NewGroupScreen() {
  const router = useRouter();
  const create = useCreateGroup();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Le nom du groupe doit contenir au moins 2 caractères.');
      return;
    }
    try {
      const res = await create.mutateAsync({ name: name.trim(), description: description.trim() || undefined });
      router.replace(`/groups/${res.group.id}/conditions`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen scroll={false}>
      <Header title="Nouveau groupe" back />
      <View style={{ flex: 1, paddingTop: spacing.md }}>
        <Text style={styles.help}>
          Donne un nom à ton groupe. Tu définiras ensuite le montant par tête, la fréquence et la date de départ.
        </Text>
        <ErrorBanner message={error} />
        <TextField
          label="Nom du groupe"
          placeholder="Ex. Tontine de la famille"
          value={name}
          onChangeText={setName}
          maxLength={80}
          autoFocus
        />
        <TextField
          label="Description (optionnel)"
          placeholder="Ex. Cotisation hebdomadaire pour les projets familiaux"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={500}
        />
        <Button title="Créer le groupe" onPress={submit} loading={create.isPending} disabled={name.trim().length < 2} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
});
