import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ConfirmDialog, ErrorBanner, ErrorState, InfoBanner, LoadingState } from '@/components/ui';
import { useGroup, useGroupMembers, useTransferOwnership } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';
import { formatDate, initiatorName } from '@/utils/format';
import { participationStatus } from '@/utils/status';
import { useT } from '@/i18n';

export default function MembersScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const me = useAuth((s) => s.user);
  const groupQuery = useGroup(groupId);
  const membersQuery = useGroupMembers(groupId);
  const transfer = useTransferOwnership(groupId);
  const [error, setError] = useState<string | null>(null);
  const [transferTarget, setTransferTarget] = useState<{ userId: string; name: string } | null>(null);
  const isOwner = groupQuery.data?.group.role === 'OWNER';
  const isActiveCycle = groupQuery.data?.cycle?.status === 'ACTIVE';

  const onTransfer = (userId: string, name: string) => setTransferTarget({ userId, name });

  const confirmTransfer = async () => {
    if (!transferTarget) return;
    setError(null);
    try {
      await transfer.mutateAsync(transferTarget.userId);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setTransferTarget(null);
    }
  };

  if (membersQuery.isLoading && !membersQuery.data) {
    return (
      <Screen scroll={false} header={<Header title={t('membersTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (membersQuery.isError && !membersQuery.data) {
    return (
      <Screen scroll={false} header={<Header title={t('membersTitle')} back />}>
        <ErrorState message={errorMessage(membersQuery.error)} onRetry={() => membersQuery.refetch()} />
      </Screen>
    );
  }
  const members = membersQuery.data?.members ?? [];

  return (
    <Screen header={<Header title={t('membersHeader')} subtitle={groupQuery.data?.group.name} back />}>
      <ErrorBanner message={error} />
      {isOwner && isActiveCycle ? (
        <InfoBanner
          message={t('membersTransferUnavailable')}
          tone="info"
        />
      ) : null}
      {members.map((m) => {
        const name = initiatorName(m.firstName, m.lastName);
        const canTransfer = isOwner && m.role !== 'OWNER' && m.userId !== me?.id && !isActiveCycle;
        return (
          <Card key={m.id}>
            <View style={styles.rowBetween}>
              <View style={styles.memberLeft}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {(m.firstName?.[0] ?? '?').toUpperCase()}
                    {(m.lastName?.[0] ?? '').toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {name}
                    {m.userId === me?.id ? t('membersYouSuffix') : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {m.role === 'OWNER' ? t('roleOwner') : t('roleMember')} • {t(m.headsCount > 1 ? 'headPlural' : 'headSingular', { count: m.headsCount })}
                    {m.turnNumbers.length > 0 ? t('membersRounds', { rounds: m.turnNumbers.join(', ') }) : ''}
                  </Text>
                  <Text style={styles.meta}>{t('membersSince', { date: formatDate(m.joinedAt) })}</Text>
                </View>
              </View>
              {m.participationStatus ? <Badge display={participationStatus(m.participationStatus)} small /> : null}
            </View>
            {canTransfer ? (
              <Button
                title={t('membersTransferBtn')}
                variant="outline"
                size="sm"
                icon="swap-horizontal-outline"
                onPress={() => onTransfer(m.userId, name)}
                loading={transfer.isPending}
                style={{ marginTop: spacing.md }}
              />
            ) : null}
          </Card>
        );
      })}

      <ConfirmDialog
        visible={Boolean(transferTarget)}
        title={t('membersTransferTitle')}
        message={transferTarget ? t('membersTransferMessage', { name: transferTarget.name }) : ''}
        confirmLabel={t('membersTransferConfirm')}
        destructive
        loading={transfer.isPending}
        onCancel={() => setTransferTarget(null)}
        onConfirm={() => void confirmTransfer()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  memberLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.primaryDark, fontWeight: '700', fontSize: 14 },
  name: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
});
