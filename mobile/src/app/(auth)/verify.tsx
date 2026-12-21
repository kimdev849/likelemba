import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, InfoBanner } from '@/components/ui';
import { authApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, radius, spacing, typography } from '@/theme';

export default function VerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ phone: string; devCode?: string }>();
  const phone = String(params.phone ?? '');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState(params.devCode ? String(params.devCode) : '');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const applySession = useAuth((s) => s.applySession);

  useEffect(() => {
    const timer = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(timer);
  }, []);

  const submit = async (value?: string) => {
    const finalCode = (value ?? code).trim();
    if (!/^\d{6}$/.test(finalCode)) {
      setError('Le code doit contenir 6 chiffres.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.verifyOtp(phone, finalCode);
      await applySession({ user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken });
      if (res.needsProfile) router.replace('/(auth)/profile-setup');
      else router.replace('/(tabs)/home');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await authApi.sendOtp(phone);
      if (res.devCode) setDevCode(res.devCode);
      setInfo('Un nouveau code a été envoyé.');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen scroll={false}>
      <Header title="Vérification" back />
      <View style={styles.body}>
        <Text style={styles.help}>
          Entre le code à 6 chiffres envoyé au <Text style={{ fontWeight: '700' }}>{phone}</Text>.
        </Text>
        <ErrorBanner message={error} />
        {info ? <InfoBanner message={info} tone="success" /> : null}
        {devCode ? <InfoBanner message={`Mode développement : code de test ${devCode}`} tone="info" /> : null}
        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(v) => {
            const digits = v.replace(/\D/g, '').slice(0, 6);
            setCode(digits);
            if (digits.length === 6) void submit(digits);
          }}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          maxLength={6}
          style={styles.otp}
          placeholder="••••••"
          placeholderTextColor={colors.textMuted}
          editable={!loading}
        />
        <Button title="Vérifier" onPress={() => submit()} loading={loading} disabled={code.length !== 6} />
        <Button
          title="Renvoyer le code"
          variant="ghost"
          onPress={resend}
          loading={resending}
          style={{ marginTop: spacing.sm }}
        />
        <Button title="Changer de numéro" variant="ghost" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingTop: spacing.lg },
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
  otp: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    height: 60,
    textAlign: 'center',
    fontSize: 28,
    letterSpacing: 10,
    fontWeight: '700',
    color: colors.text,
    marginBottom: spacing.lg,
  },
});
