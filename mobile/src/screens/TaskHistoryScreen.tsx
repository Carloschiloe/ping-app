import React, { useMemo, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, SectionList, ActivityIndicator, Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
    useConversationGroupTasks, useSendConversationMessage, useUpdateCommitment, useCancelCommitment,
    useReopenCommitment, useRespondToCommitmentProposal, useAcceptCommitment, useConfirmCommitmentProposal,
    useWithdrawCommitmentProposal,
} from '../api/queries';
import { useCloseCommitment } from '../hooks/useCloseCommitment';
import { chatReminderText, combinedReminderText, markNudged, nudgeTarget, type NudgeTarget } from '../utils/chatNudge';
import { confirmAction } from '../design/ConfirmDialog';
import { RescheduleModal } from '../components/compromisos/RescheduleModal';
import { CloseCommitmentSheet, type CloseOutcome } from '../components/compromisos/CloseCommitmentSheet';
import { useAuth } from '../context/AuthContext';
import { performCommitmentConfirm } from '../utils/commitmentConfirmDispatch';
import { awaitingMyAnswer } from '../utils/commitmentPrimaryAction';
import { CommitmentRow } from '../components/compromisos/CommitmentRow';
import { ConfirmCommitmentModal } from '../components/compromisos/ConfirmCommitmentModal';
import { outcomeOf, summarize } from '../utils/commitmentOutcome';
import { colors, gradients, radius, space } from '../design/tokens';
import { fonts, type } from '../design/typography';
import { Glass } from '../design/Glass';
import { ScreenHeader } from '../design/ScreenHeader';
import { CommitmentDetailSheet } from '../components/compromisos/CommitmentDetailSheet';
import type { TaskHistoryScreenProps } from '../navigation/types';

// Everything agreed in one chat or group. It reads like Pendientes: first
// what waits for an answer, then what is late, what is open and, at the end,
// what is closed. The same row, with the same gestures, in both places.

type SectionKey = 'answer' | 'overdue' | 'pending' | 'closed';
type Section = { key: SectionKey; title: string; data: any[] };

const timeOf = (item: any, fallback: number) => (item.due_at ? new Date(item.due_at).getTime() : fallback);
const closedAt = (item: any) => new Date(item.resolved_at || item.updated_at || item.due_at || item.created_at).getTime();

export default function TaskHistoryScreen() {
    const route = useRoute<TaskHistoryScreenProps['route']>();
    const navigation = useNavigation();
    const { user } = useAuth();
    const { conversationId, isGroup, title } = route.params;

    const { data: items = [], isLoading, isError, refetch } = useConversationGroupTasks(conversationId);

    const [personId, setPersonId] = useState<string | null>(null);
    const [detailItem, setDetailItem] = useState<any | null>(null);
    const [closeItem, setCloseItem] = useState<any | null>(null);
    const [dateItem, setDateItem] = useState<any | null>(null);
    const [confirmItem, setConfirmItem] = useState<any | null>(null);
    const [isConfirming, setIsConfirming] = useState(false);

    const { mutateAsync: sendChatMessage } = useSendConversationMessage(conversationId);
    const { mutateAsync: updateCommitment } = useUpdateCommitment();
    const { mutateAsync: cancelCommitment } = useCancelCommitment();
    const { mutate: reopenCommitment } = useReopenCommitment();
    const { mutateAsync: respondToProposal } = useRespondToCommitmentProposal();
    const { mutateAsync: acceptCommitment } = useAcceptCommitment();
    const { mutateAsync: confirmProposal } = useConfirmCommitmentProposal();
    const { mutateAsync: withdrawProposal } = useWithdrawCommitmentProposal();
    const { close: closeCommitment, isSaving: isClosing } = useCloseCommitment();

    const handleConfirmSubmit = async () => {
        if (!confirmItem) return;
        setIsConfirming(true);
        try {
            await performCommitmentConfirm(confirmItem, { acceptCommitment, respondToProposal, confirmProposal });
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setConfirmItem(null);
            void refetch();
        } catch {
            Alert.alert('No se pudo guardar tu respuesta', 'Intenta nuevamente.');
        } finally {
            setIsConfirming(false);
        }
    };

    const handleReject = async (item: any) => {
        const ok = await confirmAction({ title: 'Rechazar propuesta', message: `«${item.title}» no se convertirá en un compromiso.`, confirmLabel: 'Rechazar' });
        if (!ok) return;
        try {
            await respondToProposal({ id: item.id, decision: 'reject' });
        } catch {
            Alert.alert('No se pudo rechazar la propuesta', 'Intenta nuevamente.');
        }
    };

    const handleWithdraw = async (item: any) => {
        const ok = await confirmAction({ title: 'Retirar propuesta', message: `«${item.title}» dejará de estar pendiente.`, confirmLabel: 'Retirar' });
        if (!ok) return;
        try {
            await withdrawProposal(item.id);
        } catch {
            Alert.alert('No se pudo retirar la propuesta', 'Intenta nuevamente.');
        }
    };

    const sendReminder = async (text: string, ids: string[]) => {
        const ok = await confirmAction({ title: 'Enviar recordatorio', message: text, confirmLabel: 'Enviar', destructive: false });
        if (!ok) return;
        try {
            await sendChatMessage({ text, client_message_id: `nudge-${Date.now()}` });
            await markNudged(ids);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {
            Alert.alert('No se pudo enviar el recordatorio', 'Intenta nuevamente.');
        }
    };

    const handleNudge = (item: any) => {
        const target = nudgeTarget(item, user?.id);
        if (target) sendReminder(chatReminderText(item, target), [item.id]);
    };

    const handleCancel = async (id: string) => {
        const ok = await confirmAction({ title: 'Cancelar compromiso', message: 'Quedará en Cerrados. Puedes reabrirlo después.', confirmLabel: 'Cancelar compromiso' });
        if (!ok) return;
        try {
            await cancelCommitment({ id });
        } catch (error: any) {
            if (error?.status === 403) {
                Alert.alert('No puedes cancelarlo', 'Solo quien lo creó o quien lo aceptó puede cancelarlo.');
                return;
            }
            Alert.alert('No se pudo cancelar el compromiso', 'Intenta nuevamente.');
        }
    };

    const handleCloseSubmit = async (result: CloseOutcome, note: string, dueAt: Date | null) => {
        if (!closeItem) return;
        try {
            await closeCommitment(closeItem, result, note, dueAt);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            setCloseItem(null);
        } catch {
            Alert.alert('No se pudo guardar', 'Intenta nuevamente.');
        }
    };

    // A proposal gets a new date by proposing it; a commitment by changing it.
    const handleSaveDate = async (id: string, iso: string) => {
        try {
            if (dateItem?._isAgreementProposal) await respondToProposal({ id, decision: 'counter_propose', proposedDueAt: iso });
            else await updateCommitment({ id, data: { due_at: iso } });
        } catch {
            Alert.alert('No se pudo poner la fecha', 'Intenta nuevamente.');
        }
    };

    const people = useMemo(() => {
        const map = new Map<string, any>();
        items.forEach((t: any) => { if (t.assignee?.id) map.set(t.assignee.id, t.assignee); });
        return Array.from(map.values());
    }, [items]);

    const scoped = useMemo(() => (personId ? items.filter((t: any) => t.assigned_to_user_id === personId) : items), [items, personId]);
    const { keptPercent } = useMemo(() => summarize(scoped), [scoped]);

    const sections = useMemo<Section[]>(() => {
        const groups: Record<SectionKey, any[]> = { answer: [], overdue: [], pending: [], closed: [] };
        scoped.forEach((t: any) => {
            const result = outcomeOf(t);
            if (result === 'done' || result === 'declined') groups.closed.push(t);
            else if (awaitingMyAnswer([t], user?.id) > 0) groups.answer.push(t);
            else if (result === 'overdue') groups.overdue.push(t);
            else groups.pending.push(t);
        });
        groups.answer.sort((a, b) => timeOf(a, Infinity) - timeOf(b, Infinity));
        groups.overdue.sort((a, b) => timeOf(b, 0) - timeOf(a, 0));
        groups.pending.sort((a, b) => timeOf(a, Infinity) - timeOf(b, Infinity));
        groups.closed.sort((a, b) => closedAt(b) - closedAt(a));
        return ([
            { key: 'answer', title: 'Esperan tu respuesta', data: groups.answer },
            { key: 'overdue', title: 'Atrasados', data: groups.overdue },
            { key: 'pending', title: 'Próximos', data: groups.pending },
            { key: 'closed', title: 'Cerrados', data: groups.closed },
        ] as Section[]).filter((x) => x.data.length > 0);
    }, [scoped, user?.id]);

    // What waits on someone else in a group can be reminded in one message.
    const remindableIn = (section: Section) => (section.key === 'overdue' || section.key === 'pending'
        ? section.data
            .map((item: any) => ({ item, target: nudgeTarget(item, user?.id) }))
            .filter((x): x is { item: any; target: NudgeTarget } => !!x.target)
        : []);

    const chip = (active: boolean, label: string, onPress: () => void, key: string) => (
        <TouchableOpacity key={key} style={[styles.chip, !active && styles.chipIdle]} onPress={onPress} hitSlop={{ top: 8, bottom: 8 }} accessibilityRole="button" accessibilityState={{ selected: active }}>
            {active && <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
            <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    );

    const header = isGroup && people.length > 1 ? (
        <View style={styles.filterRow}>
            {chip(!personId, 'Todos', () => setPersonId(null), 'everyone')}
            {people.map((p: any) => chip(personId === p.id, p.id === user?.id ? 'Yo' : (p.full_name?.split(' ')[0] || 'Usuario'), () => setPersonId(p.id), p.id))}
        </View>
    ) : null;

    const renderSectionHeader = ({ section }: { section: Section }) => {
        const remindable = remindableIn(section);
        return (
            <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, section.key === 'overdue' && { color: colors.danger }, section.key === 'answer' && { color: colors.accentBright }]} accessibilityRole="header">
                    {section.title}  <Text style={styles.sectionCount}>{section.data.length}</Text>
                </Text>
                {remindable.length > 1 && (
                    <TouchableOpacity
                        onPress={() => sendReminder(
                            combinedReminderText(remindable.map((x) => x.item), remindable.map((x) => x.target)),
                            remindable.map((x) => x.item.id),
                        )}
                        hitSlop={12}
                        accessibilityRole="button"
                    >
                        <Text style={styles.sectionLink}>Recordar a todos</Text>
                    </TouchableOpacity>
                )}
                {section.key === 'closed' && keptPercent !== null && <Text style={styles.sectionNote}>{keptPercent}% cumplido</Text>}
            </View>
        );
    };

    const renderItem = ({ item, index, section }: { item: any; index: number; section: { data: any[] } }) => (
        <View style={[styles.row, index === 0 && styles.rowFirst, index === section.data.length - 1 && styles.rowLast]}>
            <Glass style={[StyleSheet.absoluteFill, styles.rowGlass]} intensity={22} tint={colors.glassTintLight} />
            {index > 0 && <View pointerEvents="none" style={styles.divider} />}
            <CommitmentRow
                commitment={item}
                currentUserId={user?.id}
                onMarkDone={(id) => setCloseItem(items.find((t: any) => t.id === id) ?? null)}
                onConfirm={setConfirmItem}
                onOpenReschedule={setDateItem}
                onOpenDetail={setDetailItem}
                onCancel={handleCancel}
                onReject={handleReject}
                onWithdraw={handleWithdraw}
                onNudge={nudgeTarget(item, user?.id) ? handleNudge : undefined}
            />
        </View>
    );

    return (
        <View style={styles.container}>
            <ScreenHeader title={title ? `Compromisos · ${title}` : 'Compromisos'} onBack={() => navigation.goBack()} />
            {isLoading ? (
                <View style={styles.loadingWrap}>
                    <ActivityIndicator size="small" color={colors.accentBright} />
                </View>
            ) : isError && !items.length ? (
                <View style={styles.emptyWrap}>
                    <View style={styles.emptyIcon}>
                        <Ionicons name="cloud-offline-outline" size={30} color={colors.accentBright} />
                    </View>
                    <Text style={styles.emptyText}>No se pudieron cargar</Text>
                    <TouchableOpacity onPress={() => void refetch()} hitSlop={12} accessibilityRole="button">
                        <Text style={styles.retry}>Reintentar</Text>
                    </TouchableOpacity>
                </View>
            ) : (
                <SectionList
                    sections={sections}
                    keyExtractor={(item) => item.id}
                    renderItem={renderItem}
                    renderSectionHeader={renderSectionHeader}
                    ListHeaderComponent={header}
                    stickySectionHeadersEnabled={false}
                    contentContainerStyle={styles.listContent}
                    ListEmptyComponent={
                        <View style={styles.emptyWrap}>
                            <View style={styles.emptyIcon}>
                                <Ionicons name="checkmark-done-outline" size={30} color={colors.accentBright} />
                            </View>
                            <Text style={styles.emptyText}>{items.length ? 'Nada con este filtro' : 'Aún no hay compromisos'}</Text>
                            <Text style={styles.emptySubtext}>{items.length ? 'Elige otra persona para ver más' : 'Lo que acuerden en este chat aparecerá aquí'}</Text>
                        </View>
                    }
                />
            )}
            <CommitmentDetailSheet
                item={detailItem}
                currentUserId={user?.id}
                onClose={() => setDetailItem(null)}
                onMarkDone={(id) => setCloseItem(items.find((t: any) => t.id === id) ?? null)}
                onReschedule={(item) => setDateItem(item)}
                onCancel={handleCancel}
                onReopen={(id) => reopenCommitment(id)}
                onConfirmRequest={setConfirmItem}
                onReject={handleReject}
                onWithdraw={handleWithdraw}
                onNudge={detailItem && nudgeTarget(detailItem, user?.id) ? handleNudge : undefined}
            />
            <CloseCommitmentSheet
                item={closeItem}
                canCancel={!!closeItem && (closeItem.owner_user_id === user?.id || closeItem.assigned_to_user_id === user?.id)}
                isSaving={isClosing}
                onClose={() => setCloseItem(null)}
                onSubmit={handleCloseSubmit}
                onReschedule={(item) => { setCloseItem(null); setDateItem(item); }}
            />
            <ConfirmCommitmentModal commitment={confirmItem} isPending={isConfirming} onCancel={() => { if (!isConfirming) setConfirmItem(null); }} onConfirm={handleConfirmSubmit} />
            <RescheduleModal item={dateItem} onClose={() => setDateItem(null)} onSaveDate={handleSaveDate} />
        </View>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    filterRow: { flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', paddingTop: space.lg },
    chip: {
        paddingHorizontal: 13,
        height: 30,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        maxWidth: 140,
    },
    chipIdle: { backgroundColor: colors.glassDim, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder },
    chipText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
    chipTextActive: { color: colors.onAccent },
    listContent: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
    sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.xs, paddingTop: space.xl, paddingBottom: space.sm + 2 },
    sectionTitle: { fontFamily: fonts.bold, fontSize: 17, letterSpacing: -0.2, color: colors.text },
    sectionCount: { fontFamily: fonts.medium, fontSize: 15, color: colors.textFaint },
    sectionLink: { fontFamily: fonts.semibold, fontSize: 14.5, color: colors.accentBright },
    sectionNote: { fontFamily: fonts.medium, fontSize: 13.5, color: colors.textFaint },
    row: { overflow: 'hidden' },
    rowFirst: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg },
    rowLast: { borderBottomLeftRadius: radius.lg, borderBottomRightRadius: radius.lg },
    rowGlass: { borderWidth: 0 },
    divider: { position: 'absolute', top: 0, left: 56, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.separator },
    loadingWrap: { paddingTop: space.xl, alignItems: 'center' },
    emptyWrap: { paddingTop: 48, alignItems: 'center' },
    emptyIcon: {
        width: 64,
        height: 64,
        borderRadius: radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accentTint,
    },
    emptyText: { ...type.headline, marginTop: space.md },
    retry: { fontFamily: fonts.semibold, fontSize: 15, color: colors.accentBright, marginTop: space.md },
    emptySubtext: { ...type.caption, color: colors.textFaint, marginTop: 4, textAlign: 'center' },
});
