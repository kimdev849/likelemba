import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Screen, Header } from '@/components/layout';
import { Badge, Button, Card, EmptyState, ErrorBanner, ErrorState, InfoBanner, LoadingState, SectionTitle } from '@/components/ui';
import { useAddHeads, useDeleteHead, useGroup, useGroupHeads, useGroupMembers, useSetTurnOrder } from '@/services/queries';
import { errorMessage } from '@/services/http';
import { colors, radius, spacing, typography } from '@/theme';
import { initiatorName } from '@/utils/format';
import { turnStatus } from '@/utils/status';

export default function HeadsScreen() {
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
    return orderedIds.some((id, index) => headById.get(id)?.turnNumber !== index + 1);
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

  const saveOrder = () => run(() => setOrder.mutateAsync({ mode: 'MANUAL', headIds: orderedIds }), 'Ordre des tours enregistré.');
  const randomOrder = () =>
    Alert.alert('Tirage au sort', 'L’ordre actuel sera remplacé par un tirage au sort aléatoire. Continuer ?', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Tirer', onPress: () => void run(() => setOrder.mutateAsync({ mode: 'RANDOM' }), 'Nouvel ordre tiré au sort.') },
    ]);

  const onAddHead = () => {
    const memberId = selectedMember ?? membersQuery.data?.members.find((m) => m.userId === groupQuery.data?.group.owner?.id)?.id;
    if (!memberId) {
      setError('Choisis un membre.');
      return;
    }
    void run(() => addHeads.mutateAsync({ groupMemberId: memberId, count: 1 }), 'Une tête a été ajoutée.');
  };

  const onDeleteHead = (headId: string, label: string) =>
    Alert.alert('Retirer la tête', `Retirer la tête de ${label} ?`, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Retirer', style: 'destructive', onPress: () => void run(() => deleteHead.mutateAsync(headId), 'Tête retirée.') },
    ]);

  if (groupQuery.isLoading || headsQuery.isLoading) {
    return (
      <Screen scroll={false}>
        <Header title="Têtes et ordre" back />
        <LoadingState />
      </Screen>
    );
  }
  if (groupQuery.isError || headsQuery.isError) {
    return (
      <Screen scroll={false}>
        <Header title="Têtes et ordre" back />
        <ErrorState message={errorMessage(groupQuery.error ?? headsQuery.error)} onRetry={() => headsQuery.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Têtes et ordre des tours" subtitle={groupQuery.data?.group.name} back />
      <ErrorBanner message={error} />
      {info ? <InfoBanner message={info} tone="success" /> : null}
      <InfoBanner
        message={`Total : ${headsQuery.data?.totalHeads ?? 0} tête${(headsQuery.data?.totalHeads ?? 0) > 1 ? 's' : ''} = ${headsQuery.data?.totalHeads ?? 0} tour${(headsQuery.data?.totalHeads ?? 0) > 1 ? 's' : ''}. Chaque tête reçoit la cagnotte à son tour.`}
        tone="info"
      />

      {!draft ? (
        <InfoBanner message="Le cycle est verrouillé : les têtes et l’ordre ne sont plus modifiables." tone="warning" />
      ) : null}

      {isOwner && draft ? (
        <>
          <SectionTitle>Ajouter une tête</SectionTitle>
          <Card>
            <Text style={styles.hint}>Choisis le membre qui reçoit une tête supplémentaire.</Text>
            {(membersQuery.data?.members ?? []).map((m) => {
              const active = selectedMember ? selectedMember === m.id : m.userId === groupQuery.data?.group.owner?.id;
              return (
                <Pressable key={m.id} onPress={() => setSelectedMember(m.id)} style={[styles.memberRow, active && styles.memberRowActive]}>
                  <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} size={18} color={active ? colors.primary : colors.textMuted} />
                  <Text style={styles.memberName}>
                    {initiatorName(m.firstName, m.lastName)} {m.userId === groupQuery.data?.group.owner?.id ? '(toi)' : ''}
                  </Text>
                  <Text style={styles.headsCount}>{m.headsCount} tête{m.headsCount > 1 ? 's' : ''}</Text>
                </Pressable>
              );
            })}
            <Button title="Ajouter une tête" onPress={onAddHead} loading={addHeads.isPending} style={{ marginTop: spacing.sm }} />
          </Card>
        </>
      ) : null}

      <SectionTitle>Ordre des bénéficiaires</SectionTitle>
      {orderedIds.length === 0 ? (
        <Card>
          <EmptyState icon="list-outline" title="Aucune tête" message="Ajoute au moins une tête par membre avant de définir l’ordre." />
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
                    Tête n°{head.headNumber}
                    {head.turnNumber != null ? ` • tour ${head.turnNumber}` : ' • pas encore placée'}
                  </Text>
                  {head.turnNumber != null && cycle ? (
                    <View style={{ marginTop: 4 }}>
                      <Badge display={turnStatus('UPCOMING')} small />
                    </View>
                  ) : null}
                </View>
                {isOwner && draft ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Pressable onPress={() => move(index, -1)} style={styles.iconBtn} accessibilityLabel="Monter">
                      <Ionicons name="chevron-up" size={18} color={index === 0 ? colors.disabled : colors.text} />
                    </Pressable>
                    <Pressable onPress={() => move(index, 1)} style={styles.iconBtn} accessibilityLabel="Descendre">
                      <Ionicons name="chevron-down" size={18} color={index === orderedIds.length - 1 ? colors.disabled : colors.text} />
                    </Pressable>
                    <Pressable onPress={() => onDeleteHead(headId, label)} style={styles.iconBtn} accessibilityLabel="Retirer">
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            </Card>
          );
        })
      )}

      {isOwner && draft && orderedIds.length > 0 ? (
        <>
          <Button
            title={orderChanged ? 'Enregistrer l’ordre' : 'Ordre enregistré'}
            onPress={saveOrder}
            loading={setOrder.isPending}
            disabled={!orderChanged}
          />
          <Button title="Tirer au sort l’ordre des tours" variant="outline" onPress={randomOrder} style={{ marginTop: spacing.sm }} />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hint: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.sm },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  memberRowActive: { backgroundColor: colors.primaryLight },
  memberName: { ...typography.bodyStrong, color: colors.text, flex: 1 },
  headsCount: { ...typography.caption, color: colors.textSecondary },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  turnCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  turnNumber: { color: colors.white, fontWeight: '700', fontSize: 15 },
  iconBtn: { padding: 6 },
});
