import React, { useRef, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, InfoBanner } from '@/components/ui';
import { authApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, radius, shadow, spacing, typography } from '@/theme';

const OTP_LENGTH = 6;

export default function VerifyScreen() {
  const t = useT();
  const router = useRouter();
  const params = useLocalSearchParams<{ phone: string; devCode?: string }>();
  const phone = String(params.phone ?? '');
  const pendingSignup = useAuth((s) => s.pendingSignup);
  const setPendingSignup = useAuth((s) => s.setPendingSignup);
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState(params.devCode ? String(params.devCode) : '');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const applySession = useAuth((s) => s.applySession);

  // The signup form data lives in memory: go back to the form if it is missing.
  if (!phone || !pendingSignup || pendingSignup.phone !== phone) {
    return <Redirect href="/(auth)/phone" />;
  }

  const submit = async (value?: string) => {
    if (loading || !pendingSignup) return;
    const finalCode = (value ?? code).trim();
    if (!/^\d{6}$/.test(finalCode)) {
      setError(t('errCode6'));
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await authApi.verifyOtp(phone, finalCode, {
        intent: 'SIGNUP',
        firstName: pendingSignup.firstName,
        lastName: pendingSignup.lastName,
        password: pendingSignup.password,
      });
      await applySession({ user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken });
      setPendingSignup(null);
      router.replace(res.needsProfile ? '/(auth)/profile-setup' : '/(tabs)/home');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (resending || !pendingSignup) return;
    setResending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await authApi.sendOtp(phone, 'SIGNUP', pendingSignup.password);
      if (res.devCode) setDevCode(res.devCode);
      setInfo(t('verifyNewCodeSent'));
      setCode('');
      inputRef.current?.focus();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen header={<Header title={t('verifyTitle')} back />}>
      <Card style={styles.card}>
        <Image
          source={require('../../../assets/splash-icon.png')}
          style={styles.logo}
          resizeMode="contain"
          accessibilityLabel="LIKELEMBA+"
        />
        <Text style={styles.title}>{t('verifyWelcome')}</Text>
        <Text style={styles.help}>
          {t('verifyHelp')} <Text style={styles.phone}>{phone}</Text>
        </Text>

        <ErrorBanner message={error} />
        {info ? <InfoBanner message={info} tone="success" /> : null}
        {devCode ? <InfoBanner message={t('verifyDemoCode', { code: devCode })} tone="info" /> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('verifyInputA11y')}
          onPress={() => inputRef.current?.focus()}
          style={styles.otpRow}
        >
          {Array.from({ length: OTP_LENGTH }).map((_, index) => {
            const char = code[index] ?? '';
            return (
              <View
                key={index}
                style={[
                  styles.otpSlot,
                  char ? styles.otpSlotFilled : null,
                  error ? styles.otpSlotError : null,
                ]}
              >
                <Text style={styles.otpDigit}>{char}</Text>
              </View>
            );
          })}
          <TextInput
            ref={inputRef}
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, '').slice(0, OTP_LENGTH);
              setCode(digits);
              if (error) setError(null);
              if (digits.length === OTP_LENGTH) void submit(digits);
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={OTP_LENGTH}
            editable={!loading}
            caretHidden
            style={styles.hiddenInput}
          />
        </Pressable>

        <Button
          title={t('verifySubmit')}
          onPress={() => void submit()}
          loading={loading}
          disabled={code.length !== OTP_LENGTH}
        />

        <View style={styles.secondaryActions}>
          <Button
            title={t('verifyResend')}
            variant="ghost"
            size="sm"
            onPress={() => void resend()}
            loading={resending}
          />
          <Button
            title={t('verifyEdit')}
            variant="ghost"
            size="sm"
            onPress={() => router.back()}
          />
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.xl, marginTop: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface, ...shadow.card },
  logo: { width: 64, height: 64, alignSelf: 'center', marginBottom: spacing.md },
  title: { ...typography.heading, color: colors.text, marginBottom: spacing.xs },
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
  phone: { fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  otpSlot: {
    flex: 1,
    height: 56,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.xs,
  },
  otpSlotFilled: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  otpSlotError: {
    borderColor: colors.danger,
  },
  otpDigit: {
    ...typography.amount,
    color: colors.white,
    fontSize: 24,
  },
  hiddenInput: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.01,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as Record<string, unknown>) : null),
  },
  secondaryActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
});