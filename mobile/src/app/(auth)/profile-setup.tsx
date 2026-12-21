import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, TextField } from '@/components/ui';
import { usersApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';

export default function ProfileSetupScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (firstName.trim().length < 1 || lastName.trim().length < 1) {
      setError('Indique ton prénom et ton nom.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await usersApi.updateMe({ firstName: firstName.trim(), lastName: lastName.trim() });
      setUser(res.user);
      router.replace('/(tabs)/home');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll={false}>
      <Header title="Ton profil" back />
      <View style={{ flex: 1, paddingTop: spacing.lg }}>
        <Text style={styles.help}>Comment veux-tu apparaître dans tes groupes ?</Text>
        <ErrorBanner message={error} />
        <TextField label="Prénom" placeholder="Ex. Paul" value={firstName} onChangeText={setFirstName} autoCapitalize="words" maxLength={60} />
        <TextField label="Nom" placeholder="Ex. Mbo" value={lastName} onChangeText={setLastName} autoCapitalize="words" maxLength={60} />
        <Button title="Continuer" onPress={submit} loading={loading} disabled={!firstName.trim() || !lastName.trim()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
});
