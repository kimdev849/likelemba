import React from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Screen } from '@/components/layout';
import { Button, Card, MenuRow } from '@/components/ui';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';
import { initiatorName } from '@/utils/format';

export default function ProfileScreen() {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const signOut = useAuth((s) => s.signOut);

  const confirmSignOut = () => {
    Alert.alert('Déconnexion', 'Veux-tu te déconnecter de LIKELEMBA+ ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Se déconnecter', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  return (
    <Screen>
      <Text style={styles.title}>Mon profil</Text>
      <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>
            {(user?.firstName?.[0] ?? '?').toUpperCase()}
            {(user?.lastName?.[0] ?? '').toUpperCase()}
          </Text>
        </View>
        <Text style={styles.name}>{initiatorName(user?.firstName, user?.lastName)}</Text>
        <Text style={styles.phone}>{user?.phone ?? ''}</Text>
        <Button
          title="Modifier mon profil"
          variant="outline"
          size="sm"
          onPress={() => router.push('/settings/edit-profile')}
          style={{ marginTop: spacing.md }}
        />
      </Card>

      <Card>
        <MenuRow icon="card-outline" title="Moyens de paiement" subtitle="Numéros Mobile Money vérifiés" onPress={() => router.push('/settings/payment-methods')} />
        <MenuRow icon="notifications-outline" title="Notifications" subtitle="Choisir les alertes reçues" onPress={() => router.push('/settings/notifications')} />
        <MenuRow icon="phone-portrait-outline" title="Changer de numéro" subtitle="Vérifié par code SMS" onPress={() => router.push('/settings/phone')} />
      </Card>

      <Card>
        <MenuRow icon="help-buoy-outline" title="Support et réclamations" subtitle="Signaler un problème de paiement ou de cagnotte" onPress={() => router.push('/support')} />
        <MenuRow icon="shield-checkmark-outline" title="Confidentialité" subtitle="Mes données restent-elles protégées ?" onPress={() => router.push('/settings/privacy')} />
      </Card>

      <Card>
        <MenuRow icon="log-out-outline" title="Se déconnecter" tone="danger" onPress={confirmSignOut} />
      </Card>
      <Text style={styles.version}>LIKELEMBA+ • version 1.0.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.title, color: colors.text, marginBottom: spacing.md },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.white, fontSize: 26, fontWeight: '700' },
  name: { ...typography.heading, color: colors.text, marginTop: spacing.md },
  phone: { ...typography.body, color: colors.textSecondary, marginTop: 2 },
  version: { ...typography.small, color: colors.textMuted, textAlign: 'center', marginTop: spacing.md },
});
