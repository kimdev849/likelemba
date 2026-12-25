import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Button, Card, ConfirmDialog, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle } from '@/components/ui';
import { useAddHeads, useDeleteHead, useGroup, useGroupHeads, useGroupMembers, useSetTurnOrder } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { initiatorName } from '@/utils/format';
import { useT } from '@/i18n';

export default function HeadsScreen() {
  const t = useT();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = String(id ?? '');
  const groupQuery = useGroup(groupId);
  const cycle = groupQuery.data?.cycle ?? null;
  const cycleId = cycle?.id;
  const headsQuery = useGroupHeads(groupId, cycleId);
  const membersQuery = useGroupMembers(groupId);
  const addHeads = useAddHeads(groupId);
  const deleteHead = useDeleteHead(groupId);
  const setOrder = useSetTurnOrder(groupId, cycleId ?? '');

  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [selectedMember, setSelectedMember] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [confirmRandom, setConfirmRandom] = useState(false);
  const [headToDelete, setHeadToDelete] = useState<{ headId: string; label: string } | null>(null);

  const heads = useMemo(() => headsQuery.data?.heads ?? [], [headsQuery.data]);
  const draft = cycle?.status === 'DRAFT';
  const isOwner = groupQuery.data?.group.role === 'OWNER';

  useEffect(() => {
    if (heads.length === 0) {
      setOrderedIds([]);
      return;
    }
    const withTurn = [...heads].sort((a, b) => {
      if (a.turnNumber != null && b.turnNumber != null) return a.turnNumber - b.turnNumber;
      if (a.turnNumber != null) return -1;
      if (b.turnNumber != null) return 1;
      return a.headNumber - b.headNumber;
    });
    setOrderedIds(withTurn.map((h) => h.id));
  }, [heads]);

  const headById = useMemo(() => new Map(heads.map((h) => [h.id, h])), [heads]);
  const orderChanged = useMemo(() => {
    if (orderedIds.length !== heads.length) return true;
    return orderedIds.some((headId, index) => headById.get(headId)?.turnNumber !== index + 1);
  }, [orderedIds, heads, headById]);

  const run = async (fn: () => Promise<unknown>, done?: string) => {
    setError(null);
    setInfo(null);
    try {
      await fn();
      if (done) setInfo(done);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= orderedIds.length) return;
    const next = [...orderedIds];
    [next[index], next[target]] = [next[target], next[index]];
    setOrderedIds(next);
  };

  const saveOrder = () => run(() => setOrder.mutateAsync({ mode: 'MANUAL', headIds: orderedIds }), t('headsOrderSavedToast'));
  const randomOrder = () => setConfirmRandom(true);
  const onDeleteHead = (headId: string, label: string) => setHeadToDelete({ headId, label });

  const onAddHead = () => {
    const memberId = selectedMember ?? membersQuery.data?.members.find((m) => m.userId === groupQuery.data?.group.owner?.id)?.id;
    if (!memberId) {
      setError(t('headsChooseMember'));
      return;
    }
    void run(() => addHeads.mutateAsync({ groupMemberId: memberId, count: 1 }), t('headsAdded'));
  };

  if (groupQuery.isLoading || headsQuery.isLoading) {
    return (
      <Screen scroll={false} header={<Header title={t('headsShortTitle')} back />}>
        <LoadingState />
      </Screen>
    );
  }
  if (groupQuery.isError || headsQuery.isError) {
    return (
      <Screen scroll={false} header={<Header title={t('headsShortTitle')} back />}>
        <ErrorState message={errorMessage(groupQuery.error ?? headsQuery.error)} onRetry={() => headsQuery.refetch()} />
      </Screen>
    );
  }

  const totalHeads = headsQuery.data?.totalHeads ?? 0;
  return (
    <Screen
      header={<Header title={t('headsTitle')} subtitle={groupQuery.data?.group.name} back />}
      footer={
        isOwner && draft && orderedIds.length > 0 ? (
          <View style={styles.footerActions}>
            <Button
              title={orderChanged ? t('headsSaveOrder') : t('headsOrderSaved')}
              onPress={saveOrder}
              loading={setOrder.isPending}
              disabled={!orderChanged}
            />
            <Button title={t('headsRandomBtn')} variant="outline" size="sm" onPress={randomOrder} />
          </View>
        ) : undefined
      }
    >
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      <InfoBanner
        message={t('headsTotalInfo', {
          shares: t(totalHeads > 1 ? 'headPlural' : 'headSingular', { count: totalHeads }),
          rounds: t(totalHeads > 1 ? 'roundPlural' : 'roundSingular', { count: totalHeads }),
        })}
        tone="info"
      />

      {!draft ? (
        <InfoBanner message={t('headsLocked')} tone="warning" />
      ) : null}

      {isOwner && draft ? (
        <>
          <SectionTitle>{t('headsAddSection')}</SectionTitle>
          <Card>
            <Text style={styles.hint}>{t('headsAddHint')}</Text>
            {(membersQuery.data?.members ?? []).map((m) => {
              const active = selectedMember ? selectedMember === m.id : m.userId === groupQuery.data?.group.owner?.id;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => setSelectedMember(m.id)}
                  style={[styles.memberRow, active && styles.memberRowActive]}
                >
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={18} color={active ? colors.primary : colors.textMuted} />
                  <Text style={styles.memberName}>
                    {initiatorName(m.firstName, m.lastName)}
                    {m.userId === groupQuery.data?.group.owner?.id ? t('membersYouSuffix') : ''}
                  </Text>
                  <Text style={styles.headsCount}>
                    {t(m.headsCount > 1 ? 'headPlural' : 'headSingular', { count: m.headsCount })}
                  </Text>
                </Pressable>
              );
            })}
            <Button title={t('headsAddBtn')} icon="add" onPress={onAddHead} loading={addHeads.isPending} style={{ marginTop: spacing.sm }} />
          </Card>
        </>
      ) : null}

      <SectionTitle>{t('headsOrderSection')}</SectionTitle>
      {orderedIds.length === 0 ? (
        <Card variant="flat">
          <EmptyState icon="list-outline" title={t('headsEmptyTitle')} message={t('headsEmptyMsg')} />
        </Card>
      ) : (
        orderedIds.map((headId, index) => {
          const head = headById.get(headId);
          if (!head) return null;
          const label = initiatorName(head.memberFirstName, head.memberLastName);
          return (
            <Card key={headId} style={{ paddingVertical: spacing.md }}>
              <View style={styles.headRow}>
                <View style={styles.turnCircle}>
                  <Text style={styles.turnNumber}>{index + 1}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.memberName}>{label}</Text>
                  <Text style={styles.hint}>
                    {t('headsHeadNo', { number: head.headNumber })}
                    {head.turnNumber != null ? ` — ${t('headsTurnPlaced', { turn: head.turnNumber })}` : ` — ${t('headsNotPlaced')}`}
                  </Text>
                </View>
                {isOwner && draft ? (
                  <View style={styles.controls}>
                    <Pressable
                      hitSlop={6}
                      disabled={index === 0}
                      onPress={() => move(index, -1)}
                      style={styles.iconBtn}
                      accessibilityLabel={t('headsMoveUp')}
                    >
                      <Ionicons name="chevron-up" size={20} color={index === 0 ? colors.disabled : colors.text} />
                    </Pressable>
                    <Pressable
                      hitSlop={6}
                      disabled={index === orderedIds.length - 1}
                      onPress={() => move(index, 1)}
                      style={styles.iconBtn}
                      accessibilityLabel={t('headsMoveDown')}
                    >
                      <Ionicons name="chevron-down" size={20} color={index === orderedIds.length - 1 ? colors.disabled : colors.text} />
                    </Pressable>
                    <Pressable
                      hitSlop={6}
                      onPress={() => onDeleteHead(headId, label)}
                      style={styles.iconBtn}
                      accessibilityLabel={t('headsRemoveA11y')}
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </Card>
          );
        })
      )}

      <ConfirmDialog
        visible={confirmRandom}
        title={t('headsRandomTitle')}
        message={t('headsRandomMessage')}
        confirmLabel={t('headsRandomConfirm')}
        loading={setOrder.isPending}
        onCancel={() => setConfirmRandom(false)}
        onConfirm={() => {
          setConfirmRandom(false);
          void run(() => setOrder.mutateAsync({ mode: 'RANDOM' }), t('headsRandomDone'));
        }}
      />

      <ConfirmDialog
        visible={Boolean(headToDelete)}
        title={t('headsRemoveTitle')}
        message={headToDelete ? t('headsRemoveMessage', { name: headToDelete.label }) : ''}
        confirmLabel={t('headsRemoveConfirm')}
        destructive
        loading={deleteHead.isPending}
        onCancel={() => setHeadToDelete(null)}
        onConfirm={() => {
          if (!headToDelete) return;
          const idToRemove = headToDelete.headId;
          setHeadToDelete(null);
          void run(() => deleteHead.mutateAsync(idToRemove), t('headsRemoved'));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 10, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  memberRowActive: { backgroundColor: colors.primaryLight },
  memberName: { ...typography.bodyStrong, color: colors.text, flex: 1 },
  headsCount: { ...typography.caption, color: colors.textSecondary },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  turnCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  turnNumber: { color: colors.white, fontWeight: '700', fontSize: 14, fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  footerActions: { gap: spacing.sm },
});
