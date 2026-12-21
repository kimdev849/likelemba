import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Button, ErrorBanner, InfoBanner, TextField } from '@/components/ui';
import { useUpdateProfile } from '@/services/queries';
import { usersApi } from '@/services/api';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';
import { normalizePhone } from '@/utils/phone';

export default function ChangePhoneScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const setUser = useAuth((s) => s.setUser);
  const updateProfile = useUpdateProfile();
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
      setInfo(`Un code a été envoyé au ${res.phone}. Entre-le pour confirmer le changement.`);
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
      setError('Le code doit contenir 6 chiffres.');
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
    <Screen>
      <Header title="Changer de numéro" back />
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      {devCode ? <InfoBanner message={`Mode développement : code de test ${devCode}`} tone="info" /> : null}
      <TextField label="Numéro actuel" value={user?.phone ?? ''} editable={false} />
      {!normalized ? (
        <>
          <TextField
            label="Nouveau numéro"
            placeholder="Ex. 06 123 45 67"
            keyboardType="phone-pad"
            value={newPhone}
            onChangeText={setNewPhone}
            hint="Congo (+242) par défaut"
            editable={!loading}
          />
          <Button title="Recevoir le code" onPress={request} loading={loading} disabled={newPhone.trim().length < 6} />
          <Text style={styles.help}>Le nouveau numéro doit être vérifié par code avant d’être utilisé pour les paiements.</Text>
        </>
      ) : (
        <>
          <TextField
            label="Code de vérification"
            placeholder="6 chiffres"
            keyboardType="number-pad"
            maxLength={6}
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, ''))}
            editable={!loading}
          />
          <Button title="Confirmer le nouveau numéro" onPress={confirm} loading={loading} disabled={code.length !== 6} />
          <Button title="Annuler" variant="ghost" onPress={() => { setNormalized(null); setCode(''); setInfo(null); setDevCode(undefined); }} style={{ marginTop: spacing.sm }} />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  help: { ...typography.caption, color: colors.textSecondary, marginTop: spacing.md },
});
