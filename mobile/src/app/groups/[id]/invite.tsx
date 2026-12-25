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
import { useT } from '@/i18n';

export default function InviteScreen() {
  const t = useT();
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
      setInfo(t('inviteCreated'));
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const share = async (code: string, shareUrl: string) => {
    try {
      await Share.share({
        message: t('inviteShareMessage', { group: groupQuery.data?.group.name ?? '', code, url: shareUrl }),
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
      <Screen scroll={false} header={<Header title={t('inviteTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (invitations.isError && !invitations.data) {
    return (
      <Screen scroll={false} header={<Header title={t('inviteTitle')} back />}>
        <ErrorState message={errorMessage(invitations.error)} onRetry={() => invitations.refetch()} />
      </Screen>
    );
  }

  const list = invitations.data?.invitations ?? [];

  return (
    <Screen header={<Header title={t('inviteHeader')} subtitle={groupQuery.data?.group.name} back />}>
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}

      <Card>
        <Text style={styles.cardTitle}>{t('inviteNew')}</Text>
        <Text style={styles.label}>{t('inviteMaxUses')}</Text>
        <View style={styles.rowWrap}>
          {[1, 2, 5, 10].map((n) => (
            <Chip key={n} label={String(n)} active={maxUses === n} onPress={() => setMaxUses(n)} />
          ))}
        </View>
        <Text style={styles.label}>{t('inviteValidity')}</Text>
        <View style={styles.rowWrap}>
          {[
            { h: 24, label: t('inviteH24') },
            { h: 72, label: t('inviteDays3') },
            { h: 168, label: t('inviteDays7') },
            { h: 720, label: t('inviteDays30') },
          ].map((o) => (
            <Chip key={o.h} label={o.label} active={hours === o.h} onPress={() => setHours(o.h)} />
          ))}
        </View>
        <Button title={t('inviteCreateBtn')} icon="add" onPress={createInvite} loading={invite.isPending} style={{ marginTop: spacing.md }} />
      </Card>

      <SectionTitle>{t('inviteExisting')}</SectionTitle>
      {list.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="mail-outline" title={t('inviteEmptyTitle')} message={t('inviteEmptyMsg')} />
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
                {t('inviteUsageMeta', { uses: inv.uses, max: inv.maxUses, date: formatDate(inv.expiresAt) })}
              </Text>
              {inv.status === 'PENDING' ? (
                <View style={styles.actionsRow}>
                  <Button title={t('inviteShare')} size="sm" variant="secondary" icon="share-social-outline" onPress={() => share(inv.code, inv.shareUrl)} style={{ flex: 1 }} />
                  <Button title={t('inviteRevoke')} size="sm" variant="danger" onPress={() => onRevoke(inv.id, inv.code)} style={{ flex: 1 }} />
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      <ConfirmDialog
        visible={Boolean(toRevoke)}
        title={t('inviteRevokeTitle')}
        message={toRevoke ? t('inviteRevokeMessage', { code: toRevoke.code }) : ''}
        confirmLabel={t('inviteRevokeConfirm')}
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
