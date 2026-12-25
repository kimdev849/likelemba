import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ErrorBanner, InfoBanner, TextField } from '@/components/ui';
import { usersApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { useT } from '@/i18n';
import { colors, radius, shadow, spacing, typography } from '@/theme';
import { normalizePhone } from '@/utils/phone';

export default function ChangePhoneScreen() {
  const t = useT();
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const [newPhone, setNewPhone] = useState('');
  const [normalized, setNormalized] = useState<string | null>(null);
  const [devCode, setDevCode] = useState<string | undefined>();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const request = async () => {
    setError(null);
    setInfo(null);
    let phone: string;
    try {
      phone = normalizePhone(newPhone, 'CG');
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setLoading(true);
    try {
      const res = await usersApi.requestPhoneChange(phone);
      setNormalized(res.phone);
      setDevCode(res.devCode);
      setInfo(t('phoneChangeSent', { phone: res.phone }));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const confirm = async () => {
    setError(null);
    if (!normalized) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t('errCode6'));
      return;
    }
    setLoading(true);
    try {
      const res = await usersApi.confirmPhoneChange(normalized, code.trim());
      setUser(res.user);
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen header={<Header title={t('phoneChangeHeader')} back />}>
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      {devCode ? <InfoBanner message={t('phoneChangeTestMode')} tone="info" /> : null}

      <Card style={styles.card}>
        <View style={styles.fieldSet}>
          <TextField label={t('phoneChangeCurrent')} value={user?.phone ?? ''} editable={false} />
          {!normalized ? (
            <>
              <TextField
                label={t('phoneChangeNew')}
                placeholder="06 123 45 67"
                keyboardType="phone-pad"
                prefix={<Text style={styles.prefix}>+242</Text>}
                value={newPhone}
                onChangeText={setNewPhone}
                hint={t('phoneChangeCountryHint')}
                editable={!loading}
              />
              <Text style={styles.help}>
                {t('phoneChangeSmsNote')}
              </Text>
            </>
          ) : (
            <>
              <TextField
                label={t('phoneChangeCodeLabel')}
                placeholder={t('phoneChangeCodePlaceholder')}
                keyboardType="number-pad"
                maxLength={6}
                value={code}
                onChangeText={(v: string) => setCode(v.replace(/\D/g, ''))}
                editable={!loading}
              />
              <Button
                title={t('phoneChangeUseOther')}
                variant="ghost"
                size="sm"
                onPress={() => {
                  setNormalized(null);
                  setCode('');
                  setInfo(null);
                  setDevCode(undefined);
                }}
              />
            </>
          )}
        </View>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.xl,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...shadow.card,
  },
  prefix: { ...typography.bodyStrong, ...typography.tabular, color: colors.textSecondary },
  help: { ...typography.small, color: colors.textSecondary, marginTop: spacing.xs },
  fieldSet: { gap: spacing.md },
});
