import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen } from '@/components/layout';
import { Button, ErrorBanner, TextField } from '@/components/ui';
import { authApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
import { normalizePhone } from '@/utils/phone';

export default function PhoneScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async () => {
    setError(null);
    let normalized: string;
    try {
      normalized = normalizePhone(phone, 'CG');
    } catch (e) {
      setError(errorMessage(e));
      return;
    }
    setLoading(true);
    try {
      const res = await authApi.sendOtp(normalized);
      router.push({
        pathname: '/(auth)/verify',
        params: { phone: res.phone, devCode: res.devCode ?? '' },
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll={false}>
      <View style={styles.hero}>
        <View style={styles.logo}>
          <Ionicons name="people" size={34} color={colors.white} />
        </View>
        <Text style={styles.title}>LIKELEMBA+</Text>
        <Text style={styles.subtitle}>Gère tes cotisations rotatives et tes cagnottes en toute confiance.</Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.heading}>Connexion</Text>
        <Text style={styles.help}>Entre ton numéro de téléphone. Nous t’envoyons un code de vérification par SMS.</Text>
        <ErrorBanner message={error} />
        <TextField
          label="Numéro de téléphone"
          placeholder="06 123 45 67"
          keyboardType="phone-pad"
          autoComplete="tel"
          value={phone}
          onChangeText={setPhone}
          hint="Congo (+242) par défaut"
          editable={!loading}
          maxLength={20}
        />
        <Button title="Recevoir le code" onPress={onSubmit} loading={loading} disabled={phone.trim().length < 6} />
        <Text style={styles.legal}>
          En continuant, tu acceptes que ton numéro soit vérifié pour sécuriser tes paiements et tes cagnottes.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: spacing.xxl, marginBottom: spacing.xl },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  title: { ...typography.title, color: colors.primaryDark, fontSize: 30 },
  subtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, paddingHorizontal: spacing.lg },
  form: { flex: 1, justifyContent: 'center', paddingBottom: spacing.xl },
  heading: { ...typography.heading, color: colors.text, marginBottom: spacing.xs },
  help: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
  legal: { ...typography.small, color: colors.textMuted, textAlign: 'center', marginTop: spacing.lg },
});
