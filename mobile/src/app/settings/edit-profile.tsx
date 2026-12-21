import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, TextField } from '@/components/ui';
import { useUpdateProfile } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';

export default function EditProfileScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const update = useUpdateProfile();
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError('Le prénom et le nom sont obligatoires.');
      return;
    }
    try {
      await update.mutateAsync({ firstName: firstName.trim(), lastName: lastName.trim() });
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Screen scroll={false}>
      <Header title="Modifier mon profil" back />
      <View style={{ flex: 1, paddingTop: spacing.md }}>
        <ErrorBanner message={error} />
        <TextField label="Prénom" value={firstName} onChangeText={setFirstName} autoCapitalize="words" maxLength={60} />
        <TextField label="Nom" value={lastName} onChangeText={setLastName} autoCapitalize="words" maxLength={60} />
        <TextField label="Téléphone" value={user?.phone ?? ''} editable={false} hint="Utilise « Changer de numéro » pour modifier ton numéro." />
        <Button title="Enregistrer" onPress={submit} loading={update.isPending} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({});
