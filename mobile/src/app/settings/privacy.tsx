import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Card } from '@/components/ui';
import { colors, spacing, typography } from '@/theme';

const POINTS = [
  {
    icon: 'phone-portrait-outline' as const,
    title: 'Ton numéro est vérifié',
    text: 'Chaque compte est lié à un numéro de téléphone vérifié par code. Les numéros affichés sont masqués (ex. +2420****567).',
  },
  {
    icon: 'lock-closed-outline' as const,
    title: 'Tes paiements sont protégés',
    text: 'Aucun paiement n’est marqué comme réussi sans confirmation du prestataire Mobile Money. Un paiement en attente reste en attente.',
  },
  {
    icon: 'shield-checkmark-outline' as const,
    title: 'Aucune pénalité inventée',
    text: 'LIKELEMBA+ n’applique aucun frais de retard automatique. Seules les règles définies par ton groupe s’appliquent.',
  },
  {
    icon: 'information-circle-outline' as const,
    title: 'Commission transparente',
    text: 'La commission LIKELEMBA+ est désactivée par défaut. Quand elle est active, son montant est affiché avant chaque paiement.',
  },
  {
    icon: 'time-outline' as const,
    title: 'Historique conservé',
    text: 'La fin d’un cycle ne supprime pas le groupe : les cycles terminés et leurs opérations restent consultables.',
  },
  {
    icon: 'alert-circle-outline' as const,
    title: 'Actions sensibles tracées',
    text: 'Les changements de conditions, de responsable, de numéro ou de statut de paiement sont enregistrés pour la sécurité de tous.',
  },
];

export default function PrivacyScreen() {
  return (
    <Screen>
      <Header title="Confidentialité" subtitle="Comment LIKELEMBA+ protège tes données" back />
      {POINTS.map((p) => (
        <Card key={p.title}>
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            <Ionicons name={p.icon} size={22} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>{p.title}</Text>
              <Text style={styles.text}>{p.text}</Text>
            </View>
          </View>
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { ...typography.bodyStrong, color: colors.text },
  text: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
});
