import React, { useRef, useState } from 'react';
import { StyleSheet, Text, type TextInput } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, TextField } from '@/components/ui';
import { usersApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, spacing, typography } from '@/theme';

export default function ProfileSetupScreen() {
  const t = useT();
  const router = useRouter();
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [firstName, setFirstName] = useState(user?.firstName ?? '');
  const [lastName, setLastName] = useState(user?.lastName ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  if (status === 'anonymous') return <Redirect href="/(auth)/phone" />

  const submit = async () => {
    if (loading) return;
    if (firstName.trim().length < 1 || lastName.trim().length < 1) {
      setError(t('profileSetupErrName'));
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
    <Screen header={<Header title={t('profileSetupHeader')} back />}>
      <Card style={styles.card}>
        <Text style={styles.title}>{t('profileSetupTitle')}</Text>
        <Text style={styles.help}>{t('profileSetupHelp')}</Text>
        <ErrorBanner message={error} />
        <TextField
          label={t('firstName')}
          placeholder={t('authFirstNamePlaceholder')}
          value={firstName}
          onChangeText={setFirstName}
          autoCapitalize="words"
          autoComplete="given-name"
          returnKeyType="next"
          onSubmitEditing={() => lastNameRef.current?.focus()}
          maxLength={60}
        />
        <TextField
          ref={lastNameRef}
          label={t('lastName')}
          placeholder={t('authLastNamePlaceholder')}
          value={lastName}
          onChangeText={setLastName}
          autoCapitalize="words"
          autoComplete="family-name"
          returnKeyType="done"
          onSubmitEditing={() => {
            if (firstName.trim() && lastName.trim() && !loading) void submit();
          }}
          maxLength={60}
        />
        <Button
          title={t('save')}
          onPress={submit}
          loading={loading}
          disabled={!firstName.trim() || !lastName.trim()}
          style={{ marginTop: spacing.xs }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, marginTop: spacing.md },
  title: { ...typography.heading, color: colors.text, marginBottom: spacing.xs },
  help: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.lg, lineHeight: 19 },
});