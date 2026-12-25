import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View, type TextInput } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Screen } from '@/components/layout';
import { Button, Card, ErrorBanner, TextField } from '@/components/ui';
import { authApi, type AuthIntent } from '@/services/api';
import { errorCode, errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, radius, shadow, spacing, typography } from '@/theme';
import { normalizePhone } from '@/utils/phone';

const PASSWORD_MIN = 8;

export default function PhoneScreen() {
  const t = useT();
  const router = useRouter();
  const status = useAuth((s) => s.status);
  const applySession = useAuth((s) => s.applySession);
  const setPendingSignup = useAuth((s) => s.setPendingSignup);
  const [intent, setIntent] = useState<AuthIntent>('LOGIN');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const lastNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const switchIntent = (next: AuthIntent) => {
    if (loading || next === intent) return;
    setIntent(next);
    setPassword('');
    setError(null);
    setErrorKey(null);
  };

  // Already signed in: never show the login form again.
  if (status === 'authenticated') return <Redirect href="/(tabs)/home" />

  const login = async () => {
    if (loading) return;
    setError(null);
    setErrorKey(null);
    if (!password) {
      setError(t('authErrPasswordRequired'));
      return;
    }
    let normalized: string;
    try {
      normalized = normalizePhone(phone, 'CG');
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.login(normalized, password);
      await applySession({ user: res.user, accessToken: res.accessToken, refreshToken: res.refreshToken });
      router.replace(res.needsProfile ? '/(auth)/profile-setup' : '/(tabs)/home');
    } catch (e) {
      setError(errorMessage(e));
      setErrorKey(errorCode(e));
    } finally {
      setLoading(false);
    }
  };

  const signup = async () => {
    if (loading) return;
    setError(null);
    setErrorKey(null);
    if (!firstName.trim() || !lastName.trim()) {
      setError(t('authErrNameRequired'));
      return;
    }
    if (password.length < PASSWORD_MIN) {
      setError(t('authErrPasswordShort', { min: PASSWORD_MIN }));
      return;
    }
    let normalized: string;
    try {
      normalized = normalizePhone(phone, 'CG');
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.sendOtp(normalized, 'SIGNUP', password);
      setPendingSignup({
        phone: res.phone,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        password,
      });
      router.push({
        pathname: '/(auth)/verify',
        params: { phone: res.phone, devCode: res.devCode ?? '' },
      });
    } catch (e) {
      setError(errorMessage(e));
      setErrorKey(errorCode(e));
    } finally {
      setLoading(false);
    }
  };

  const isLogin = intent === 'LOGIN';
  const canSubmit = isLogin
    ? phone.trim().length >= 6 && password.length > 0
    : phone.trim().length >= 6 && password.length >= PASSWORD_MIN && firstName.trim().length > 0 && lastName.trim().length > 0;

  return (
    <Screen contentStyle={styles.container}>
      <View style={styles.brandBlock}>
        <Image
          source={require('../../../assets/splash-icon.png')}
          style={styles.brandLogo}
          resizeMode="contain"
          accessibilityLabel="LIKELEMBA+"
        />
        <Text style={styles.brandName}>LIKELEMBA+</Text>
      </View>

      <Card style={styles.formCard}>
        <View style={styles.tabs}>
          {(['LOGIN', 'SIGNUP'] as AuthIntent[]).map((value) => {
            const active = intent === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => switchIntent(value)}
                style={[styles.tab, active && styles.tabActive]}
              >
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t(value === 'LOGIN' ? 'authTabLogin' : 'authTabSignup')}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.heading}>{t(isLogin ? 'authHello' : 'authWelcome')}</Text>
        <ErrorBanner message={error} />
        {errorKey === 'PHONE_ALREADY_REGISTERED' ? (
          <Pressable onPress={() => switchIntent('LOGIN')} style={styles.switchHint}>
            <Text style={styles.switchHintText}>{t('authAlreadyAccount')}</Text>
          </Pressable>
        ) : null}

        {!isLogin ? (
          <View style={styles.nameRow}>
            <View style={styles.nameField}>
              <TextField
                label={t('firstName')}
                placeholder={t('authFirstNamePlaceholder')}
                value={firstName}
                onChangeText={setFirstName}
                autoCapitalize="words"
                autoComplete="given-name"
                returnKeyType="next"
                onSubmitEditing={() => lastNameRef.current?.focus()}
                editable={!loading}
                maxLength={60}
              />
            </View>
            <View style={styles.nameField}>
              <TextField
                ref={lastNameRef}
                label={t('lastName')}
                placeholder={t('authLastNamePlaceholder')}
                value={lastName}
                onChangeText={setLastName}
                autoCapitalize="words"
                autoComplete="family-name"
                returnKeyType="next"
                editable={!loading}
                maxLength={60}
              />
            </View>
          </View>
        ) : null}

        <TextField
          label={t('authPhoneLabel')}
          placeholder="06 123 45 67"
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="next"
          prefix={
            <View style={styles.prefix}>
              <Text style={styles.prefixCode}>CG</Text>
              <Text style={styles.prefixDial}>+242</Text>
            </View>
          }
          value={phone}
          onChangeText={setPhone}
          editable={!loading}
          maxLength={20}
        />

        <TextField
          label={t('authPasswordLabel')}
          placeholder={t(isLogin ? 'authPasswordPlaceholderLogin' : 'authPasswordPlaceholderSignup')}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          textContentType={isLogin ? 'password' : 'newPassword'}
          returnKeyType="done"
          onSubmitEditing={() => {
            if (canSubmit && !loading) void (isLogin ? login() : signup());
          }}
          value={password}
          onChangeText={setPassword}
          editable={!loading}
          maxLength={128}
        />

        <Text style={styles.smsNote}>
          {t(isLogin ? 'authLoginNote' : 'authSignupNote')}
        </Text>
        <Button
          title={t(isLogin ? 'authLoginButton' : 'authSignupButton')}
          onPress={() => void (isLogin ? login() : signup())}
          loading={loading}
          disabled={!canSubmit}
          style={{ marginTop: spacing.xs }}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    paddingTop: spacing.xxl,
    paddingBottom: spacing.xxl,
  },
  brandBlock: {
    alignItems: 'center',
    paddingHorizontal: spacing.md,
    marginBottom: spacing.xl,
  },
  brandLogo: {
    width: 96,
    height: 96,
    marginBottom: spacing.md,
  },
  brandName: {
    ...typography.display,
    fontSize: 32,
    color: colors.text,
    letterSpacing: 0.6,
    marginTop: spacing.xs,
  },
  formCard: {
    padding: spacing.xl,
    borderRadius: radius.xl,
    backgroundColor: colors.surface,
    ...shadow.card,
    marginHorizontal: spacing.md,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.lg,
    padding: 6,
    marginBottom: spacing.lg,
    overflow: 'hidden',
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderRadius: radius.lg,
    marginHorizontal: 2,
  },
  tabActive: {
    backgroundColor: colors.primary,
  },
  tabText: {
    ...typography.bodyStrong,
    color: colors.textSecondary,
  },
  tabTextActive: {
    color: colors.white,
  },
  heading: { ...typography.heading, color: colors.text, marginBottom: spacing.md, textAlign: 'center' },
  switchHint: { marginTop: -spacing.xs, marginBottom: spacing.md, alignSelf: 'flex-start' },
  switchHintText: { ...typography.captionStrong, color: colors.primary },
  nameRow: { flexDirection: 'row', gap: spacing.sm },
  nameField: { flex: 1 },
  prefix: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  prefixCode: { ...typography.smallStrong, color: colors.textMuted },
  prefixDial: { ...typography.bodyStrong, color: colors.text, fontVariant: ['tabular-nums'] },
  smsNote: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.xs },
});