import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, InfoBanner, TextField } from '@/components/ui';
import { useCreateGroup } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';

export default function NewGroupScreen() {
  const router = useRouter();
  const create = useCreateGroup();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(null);
    if (name.trim().length < 2) {
      setError('Le nom du groupe doit contenir au moins 2 caractères.');
      return;
    }
    setLoading(true);
    try {
      const res = await create.mutateAsync({ name: name.trim(), description: description.trim() || undefined });
      router.replace(`/groups/${res.group.id}/conditions`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen
      header={<Header title="Nouveau groupe" back />}
      footer={
        <Button
          title="Créer le groupe"
          onPress={submit}
          loading={create.isPending || loading}
          disabled={name.trim().length < 2}
        />
      }
    >
      <Text style={styles.help}>
        Choisissez un nom. Les règles seront définies ensuite.
      </Text>
      <ErrorBanner message={error} />
      {create.isPending && !error ? (
        <InfoBanner message="Création du groupe en cours..." tone="info" />
      ) : null}
      <Card style={styles.card}>
        <View style={styles.fieldSet}>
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
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.md },
  card: { padding: spacing.xl, marginHorizontal: spacing.md, marginTop: spacing.md },
  fieldSet: { gap: spacing.md },
});
