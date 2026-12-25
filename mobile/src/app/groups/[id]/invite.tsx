import React, { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, Chip, ConfirmDialog, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle } from '@/components/ui';
import { useGroup, useInvitations, useInvite, useRevokeInvitation } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, spacing, typography } from '@/theme';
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
  const [toRevoke, setToRevoke] = useState<{ id: string; code: string } | null>(null);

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
      // cancelled or unavailable
    }
  };

  const onRevoke = (invitationId: string, code: string) => setToRevoke({ id: invitationId, code });

  const confirmRevoke = async () => {
    if (!toRevoke) return;
    setError(null);
    try {
      await revoke.mutateAsync(toRevoke.id);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setToRevoke(null);
    }
  };

  if (invitations.isLoading && !invitations.data) {
    return (
      <Screen scroll={false} header={<Header title="Invitations" back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (invitations.isError && !invitations.data) {
    return (
      <Screen scroll={false} header={<Header title="Invitations" back />}>
        <ErrorState message={errorMessage(invitations.error)} onRetry={() => invitations.refetch()} />
      </Screen>
    );
  }

  const list = invitations.data?.invitations ?? [];

  return (
    <Screen header={<Header title="Inviter des membres" subtitle={groupQuery.data?.group.name} back />}>
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}

      <Card>
        <Text style={styles.cardTitle}>Nouvelle invitation</Text>
        <Text style={styles.label}>Nombre d’utilisations</Text>
        <View style={styles.rowWrap}>
          {[1, 2, 5, 10].map((n) => (
            <Chip key={n} label={String(n)} active={maxUses === n} onPress={() => setMaxUses(n)} />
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
            <Chip key={o.h} label={o.label} active={hours === o.h} onPress={() => setHours(o.h)} />
          ))}
        </View>
        <Button title="Créer l’invitation" icon="add" onPress={createInvite} loading={invite.isPending} style={{ marginTop: spacing.md }} />
      </Card>

      <SectionTitle>Invitations existantes</SectionTitle>
      {list.length === 0 ? (
        <Card variant="flat">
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
                Utilisée {inv.uses}/{inv.maxUses} fois — expire le {formatDate(inv.expiresAt)}
              </Text>
              {inv.status === 'PENDING' ? (
                <View style={styles.actionsRow}>
                  <Button title="Partager" size="sm" variant="secondary" icon="share-social-outline" onPress={() => share(inv.code, inv.shareUrl)} style={{ flex: 1 }} />
                  <Button title="Révoquer" size="sm" variant="danger" onPress={() => onRevoke(inv.id, inv.code)} style={{ flex: 1 }} />
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      <ConfirmDialog
        visible={Boolean(toRevoke)}
        title="Révoquer l’invitation"
        message={toRevoke ? `Le code ${toRevoke.code} ne sera plus utilisable. Continuer ?` : ''}
        confirmLabel="Révoquer"
        destructive
        loading={revoke.isPending}
        onCancel={() => setToRevoke(null)}
        onConfirm={() => void confirmRevoke()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { ...typography.subheading, color: colors.text, marginBottom: spacing.sm },
  label: { ...typography.label, color: colors.text, marginBottom: 6, marginTop: spacing.sm },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: { ...typography.heading, color: colors.primaryDark, letterSpacing: 2, fontVariant: ['tabular-nums'] },
  meta: { ...typography.caption, color: colors.textSecondary, marginTop: 4 },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
});
