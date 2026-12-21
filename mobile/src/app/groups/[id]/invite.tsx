import React, { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle } from '@/components/ui';
import { useGroup, useInvitations, useInvite, useRevokeInvitation } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { formatDate } from '@/utils/format';
import { invitationStatus } from '@/utils/status';

export default function InviteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const invitations = useInvitations(groupId);
  const invite = useInvite(groupId);
  const revoke = useRevokeInvitation(groupId);
  const [maxUses, setMaxUses] = useState(1);
  const [hours, setHours] = useState(168);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const createInvite = async () => {
    setError(null);
    setInfo(null);
    try {
      await invite.mutateAsync({ maxUses, expiresInHours: hours });
      setInfo('Invitation créée. Partage le code avec le membre.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const share = async (code: string, shareUrl: string) => {
    try {
      await Share.share({
        message: `Rejoins le groupe « ${groupQuery.data?.group.name ?? ''} » sur LIKELEMBA+ avec le code ${code} : ${shareUrl}`,
      });
    } catch {
      // user cancelled or sharing unavailable
    }
  };

  const onRevoke = (invitationId: string, code: string) =>
    Alert.alert('Révoquer l’invitation', `Le code ${code} ne sera plus utilisable. Continuer ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Révoquer',
        style: 'destructive',
        onPress: async () => {
          setError(null);
          try {
            await revoke.mutateAsync(invitationId);
          } catch (e) {
            setError(errorMessage(e));
          }
        },
      },
    ]);

  if (invitations.isLoading && !invitations.data) {
    return (
      <Screen scroll={false}>
        <Header title="Invitations" back />
        <LoadingState />
      </Screen>
    );
  }
  if (invitations.isError && !invitations.data) {
    return (
      <Screen scroll={false}>
        <Header title="Invitations" back />
        <ErrorState message={errorMessage(invitations.error)} onRetry={() => invitations.refetch()} />
      </Screen>
    );
  }

  const list = invitations.data?.invitations ?? [];

  return (
    <Screen>
      <Header title="Inviter des membres" subtitle={groupQuery.data?.group.name} back />
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}

      <Card>
        <Text style={styles.cardTitle}>Nouvelle invitation</Text>
        <Text style={styles.label}>Nombre d’utilisations</Text>
        <View style={styles.rowWrap}>
          {[1, 2, 5, 10].map((n) => (
            <Pressable key={n} onPress={() => setMaxUses(n)} style={[styles.chip, maxUses === n && styles.chipActive]}>
              <Text style={[styles.chipText, maxUses === n && { color: colors.white }]}>{n}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.label}>Validité</Text>
        <View style={styles.rowWrap}>
          {[
            { h: 24, label: '24 h' },
            { h: 72, label: '3 jours' },
            { h: 168, label: '7 jours' },
            { h: 720, label: '30 jours' },
          ].map((o) => (
            <Pressable key={o.h} onPress={() => setHours(o.h)} style={[styles.chip, hours === o.h && styles.chipActive]}>
              <Text style={[styles.chipText, hours === o.h && { color: colors.white }]}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
        <Button title="Créer l’invitation" icon="add" onPress={createInvite} loading={invite.isPending} style={{ marginTop: spacing.md }} />
      </Card>

      <SectionTitle>Invitations existantes</SectionTitle>
      {list.length === 0 ? (
        <Card>
          <EmptyState icon="mail-outline" title="Aucune invitation" message="Crée une invitation pour ajouter des membres au groupe." />
        </Card>
      ) : (
        list.map((inv) => {
          const display = invitationStatus(inv.status);
          return (
            <Card key={inv.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.code}>{inv.code}</Text>
                <Badge display={display} small />
              </View>
              <Text style={styles.meta}>
                Utilisée {inv.uses}/{inv.maxUses} fois • expire le {formatDate(inv.expiresAt)}
              </Text>
              {inv.status === 'PENDING' ? (
                <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }}>
                  <Button title="Partager" size="sm" variant="secondary" icon="share-social-outline" onPress={() => share(inv.code, inv.shareUrl)} style={{ flex: 1 }} />
                  <Button title="Révoquer" size="sm" variant="danger" onPress={() => onRevoke(inv.id, inv.code)} style={{ flex: 1 }} />
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  label: { ...typography.label, color: colors.text, marginBottom: 6, marginTop: spacing.xs },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.captionStrong, color: colors.textSecondary },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { ...typography.heading, color: colors.primaryDark, letterSpacing: 2 },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
});
