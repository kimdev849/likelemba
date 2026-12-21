import React, { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, ErrorBanner, ErrorState, LoadingState } from '@/components/ui';
import { useGroup, useGroupMembers, useTransferOwnership } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { useAuth } from '@/store/auth';
import { colors, spacing, typography } from '@/theme';
import { formatDate, initiatorName } from '@/utils/format';
import { participationStatus } from '@/utils/status';

export default function MembersScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const me = useAuth((s) => s.user);
  const groupQuery = useGroup(groupId);
  const membersQuery = useGroupMembers(groupId);
  const transfer = useTransferOwnership(groupId);
  const [error, setError] = useState<string | null>(null);
  const isOwner = groupQuery.data?.group.role === 'OWNER';
  const isActiveCycle = groupQuery.data?.cycle?.status === 'ACTIVE';

  const onTransfer = (userId: string, name: string) =>
    Alert.alert(
      'Transférer la responsabilité',
      `Donner le rôle de responsable à ${name} ? Tu deviendras simple membre et ne pourras plus gérer les conditions, les invitations ni les têtes.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Transférer',
          style: 'destructive',
          onPress: async () => {
            setError(null);
            try {
              await transfer.mutateAsync(userId);
            } catch (e) {
              setError(errorMessage(e));
            }
          },
        },
      ],
    );

  if (membersQuery.isLoading && !membersQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Membres" back />
        <LoadingState />
      </Screen>
    );
  }
  if (membersQuery.isError && !membersQuery.data) {
    return (
      <Screen scroll={false}>
        <Header title="Membres" back />
        <ErrorState message={errorMessage(membersQuery.error)} onRetry={() => membersQuery.refetch()} />
      </Screen>
    );
  }
  const members = membersQuery.data?.members ?? [];

  return (
    <Screen>
      <Header title="Membres du groupe" subtitle={groupQuery.data?.group.name} back />
      <ErrorBanner message={error} />
      {members.map((m) => {
        const name = initiatorName(m.firstName, m.lastName);
        const canTransfer = isOwner && m.role !== 'OWNER' && m.userId !== me?.id && !isActiveCycle;
        return (
          <Card key={m.id}>
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>{(m.firstName?.[0] ?? '?').toUpperCase()}{(m.lastName?.[0] ?? '').toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>
                    {name}
                    {m.userId === me?.id ? ' (toi)' : ''}
                  </Text>
                  <Text style={styles.meta}>
                    {m.role === 'OWNER' ? 'Responsable' : 'Membre'} • {m.headsCount} tête{m.headsCount > 1 ? 's' : ''}
                    {m.turnNumbers.length > 0 ? ` • tour${m.turnNumbers.length > 1 ? 's' : ''} ${m.turnNumbers.join(', ')}` : ''}
                  </Text>
                  <Text style={styles.meta}>Membre depuis le {formatDate(m.joinedAt)}</Text>
                </View>
              </View>
              {m.participationStatus ? <Badge display={participationStatus(m.participationStatus)} small /> : null}
            </View>
            {canTransfer ? (
              <Button
                title="Donner la responsabilité"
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
      {isOwner && isActiveCycle ? (
        <Text style={styles.hint}>
          <Ionicons name="information-circle-outline" size={13} color={colors.textSecondary} /> Le transfert de responsabilité est
          disponible lorsque aucun cycle n’est en cours.
        </Text>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.primaryDark, fontWeight: '700', fontSize: 14 },
  name: { ...typography.bodyStrong, color: colors.text },
  meta: { ...typography.small, color: colors.textSecondary, marginTop: 1 },
  hint: { ...typography.small, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
});
