import React, { useState } from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, ScrollView, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns/format';
import { isSameYear } from 'date-fns/isSameYear';
import { es } from 'date-fns/locale/es';
import { normalizeCommitmentStatus } from '../../utils/commitmentStatus';
import { resolveConversationId, canViewOriginConversation, getWaitingLabel, isProposalDatePassed, getStatusLabel, isCommitmentOverdue } from '../../utils/commitmentDisplay';
import { getCommitmentPrimaryAction } from '../../utils/commitmentPrimaryAction';
import { getProposalParticipationState, getProposalWaitingLabel } from '../../utils/agreement';
import { dueText, newDateText } from '../../utils/commitmentWhen';
import { AgreementParticipantsList } from '../AgreementParticipantsList';
import { useNavigation } from '@react-navigation/native';
import type { ChatsTabNavigationProp } from '../../navigation/types';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, gradients, radius, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';
import { SheetFill, sheetSurface, useSheetBottom } from '../../design/Sheet';

interface CommitmentDetailSheetProps {
    item: any | null;
    currentUserId?: string;
    contacts?: any[];
    participants?: any[];
    onClose: () => void;
    onMarkDone?: (id: string) => void;
    onReschedule?: (item: any) => void;
    onReopen?: (id: string) => void;
    onCancel?: (id: string) => void;
    // PING — ARCHIVE UX AUDIT + IMPLEMENTATION: physical certification
    // showed this exact footer (Ver en chat / Reprogramar / Completar /
    // Cancelar for an active item; Ver detalle/Ver conversación/Reabrir for
    // a finished one) with NO way to archive -- archiveCommitment already
    // existed end-to-end in backend (archived_at, status untouched) but no
    // UI called it. Independent from onCancel (status -> cancelled):
    // Archivar never changes status, only archived_at, and is valid in
    // every commitment state (active, resolved, cancelled), never for a
    // proposal.
    onArchive?: (id: string) => void;
    // PING — ARCHIVE LIFECYCLE COMPLETION: contraparte simétrica de
    // onArchive, ofrecida SOLO cuando el item ya está archivado (isArchived
    // derivado de item.archived_at). Limpia archived_at exclusivamente --
    // nunca reabre/completa/cancela; el status canónico ya existente decide
    // qué acciones vuelven a estar disponibles una vez restaurado.
    onRestore?: (id: string) => void;
    // M-1H v5 — abre el mismo ConfirmCommitmentModal ya usado desde la fila
    // (handleRequestConfirm), para aceptar una commitment_proposal o
    // confirmar un commitment canónico desde el detalle. "Proponer otra
    // fecha"/"Rechazar" desde este sheet quedan fuera de esta corrección
    // (ver Riesgos del reporte) -- ya existen vía GroupTaskCard.tsx en el
    // contexto de chat.
    onConfirmRequest?: (item: any) => void;
    // Waiting on someone else: a friendly reminder in the chat it came from.
    onNudge?: (item: any) => void;
    // Someone else's proposal can be turned down; one's own, taken back.
    onReject?: (item: any) => void;
    onWithdraw?: (item: any) => void;
}

function formatDetailDate(iso?: string | null) {
    if (!iso) return 'Sin fecha';
    const date = new Date(iso);
    const text = format(date, isSameYear(date, new Date()) ? "eeee d 'de' MMMM, HH:mm" : "eeee d 'de' MMMM yyyy, HH:mm", { locale: es });
    return text.charAt(0).toUpperCase() + text.slice(1);
}

type IconName = keyof typeof Ionicons.glyphMap;

function Fact({ icon, text, hint, late, accent }: { icon: IconName; text: string; hint?: string | null; late?: boolean; accent?: boolean }) {
    const color = late ? colors.danger : accent ? colors.accentBright : colors.textSoft;
    return (
        <View style={styles.fact}>
            <Ionicons name={icon} size={20} color={color} />
            <View style={styles.factBody}>
                <Text style={[styles.factText, accent && { color }]}>{text}</Text>
                {!!hint && <Text style={[styles.factHint, { color }]}>{hint}</Text>}
            </View>
        </View>
    );
}

function MainButton({ label, onPress }: { label: string; onPress: () => void }) {
    return (
        <TouchableOpacity style={styles.mainBtn} onPress={onPress} activeOpacity={0.85} accessibilityRole="button">
            <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <Text style={styles.mainBtnText}>{label}</Text>
        </TouchableOpacity>
    );
}

function QuietButton({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
    const color = danger ? colors.danger : colors.text;
    return (
        <TouchableOpacity style={styles.quietBtn} onPress={onPress} accessibilityRole="button">
            <Ionicons name={icon} size={18} color={color} />
            <Text style={[styles.quietText, { color }]} numberOfLines={1}>{label}</Text>
        </TouchableOpacity>
    );
}

export function CommitmentDetailSheet({
    item,
    currentUserId,
    contacts = [],
    participants = [],
    onClose,
    onMarkDone,
    onReschedule,
    onReopen,
    onCancel: onCancelProp,
    onConfirmRequest,
    onArchive,
    onRestore,
    onNudge,
    onReject,
    onWithdraw,
}: CommitmentDetailSheetProps) {
    const navigation = useNavigation<ChatsTabNavigationProp>();
    const paddingBottom = useSheetBottom(32);
    // Which item has its extra options open: another one starts closed again.
    const [moreFor, setMoreFor] = useState<string | null>(null);

    if (!item) return null;

    const status = normalizeCommitmentStatus(item.status);
    const conversationId = resolveConversationId(item);
    const hasConversation = canViewOriginConversation(item);
    const waiting = getWaitingLabel(item, currentUserId, contacts);

    const isFinished = ['resolved', 'cancelled', 'rejected'].includes(status);
    // Only the creator or the person it was given to may cancel it.
    const onCancel = currentUserId && (item.owner_user_id === currentUserId || item.assigned_to_user_id === currentUserId) ? onCancelProp : undefined;
    // PING — ARCHIVE LIFECYCLE COMPLETION: archive is a VISIBILITY state,
    // orthogonal to isFinished -- an active, resolved, or cancelled
    // commitment can all be archived. While archived, this footer offers
    // ONLY Ver en chat/Restaurar -- never Reprogramar/Completar/Cancelar,
    // regardless of the underlying canonical status.
    const isArchived = !!item.archived_at;
    // M-1H v5 — REGLA PRINCIPAL (hallazgo real físico, caso "Entrenar"): este
    // sheet mostraba "Completar"/"Archivar"/"Reprogramar" para CUALQUIER
    // item no finalizado, incluida una commitment_proposal pendiente -- eso
    // nunca es correcto: una proposal no es un commitment activo todavía.
    const isProposal = item._isAgreementProposal === true;
    const primaryAction = getCommitmentPrimaryAction(item, currentUserId);
    const proposalWaitingLabel = isProposal ? getProposalWaitingLabel(item, currentUserId) : null;
    const proposalDatePassed = isProposal && isProposalDatePassed(item.due_at);

    const isOverdue = isCommitmentOverdue(item);
    const newDate = newDateText(item, currentUserId);
    const participation = isProposal ? getProposalParticipationState(item, currentUserId) : null;
    const canRespond = isProposal && primaryAction === 'accept' && !!participation?.actorHasRecordedResponse;
    const canWithdraw = isProposal && item.owner_user_id === currentUserId && status === 'proposed';
    const mine = item.owner_user_id === currentUserId;
    const forMe = !item.assigned_to_user_id || item.assigned_to_user_id === currentUserId;
    const person = mine && forMe ? null
        : mine ? (item.assignee?.full_name ? `Lo tiene que hacer ${item.assignee.full_name}` : null)
            : item.owner?.full_name ? `${isProposal ? 'Lo propone' : 'Te lo pidió'} ${item.owner.full_name}` : null;
    const moreOpen = moreFor === item.id;
    const hasMore = !isArchived && ((canRespond && !!onReject) || (canWithdraw && !!onWithdraw)
        || (!isProposal && ((!isFinished && !!onCancel) || !!onArchive)));

    const goToChat = () => {
        if (!conversationId) return;
        onClose();
        navigation.navigate('Chats', {
            screen: 'Chat',
            params: {
                conversationId,
                isGroup: true,
                otherUser: null,
                groupMetadata: { id: conversationId, name: null, avatar_url: null },
                mode: 'chat',
                scrollToMessageId: item.message_id || undefined,
                commitmentId: item.id,
                commitmentTitle: item.title,
            },
        });
    };

    return (
        <Modal visible={!!item} transparent animationType="slide" onRequestClose={onClose}>
            <Pressable style={styles.overlay} onPress={onClose} />
            <View style={[styles.sheet, { paddingBottom }]}>
                <SheetFill />
                <View style={styles.handle} />

                {/* Header */}
                <View style={styles.header}>
                    <Text style={[styles.title, { color: colors.text }]} numberOfLines={3}>
                        {item.title}
                    </Text>
                    <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Cerrar">
                        <Ionicons name="close" size={22} color={colors.textSoft} />
                    </TouchableOpacity>
                </View>

                <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
                    {/* What it is, in the words of whoever reads it. */}
                    <View style={styles.facts}>
                        <Fact icon="calendar-outline" text={formatDetailDate(item.due_at)} hint={isOverdue ? dueText(item.due_at, true) : null} late={isOverdue} />
                        {!!newDate && <Fact icon="swap-horizontal-outline" text={newDate} accent />}
                        {!!person && <Fact icon="person-outline" text={person} />}
                        {isFinished && <Fact icon={status === 'resolved' ? 'checkmark-circle-outline' : 'close-circle-outline'} text={getStatusLabel(status)} />}
                        {!!waiting && !newDate && primaryAction !== 'accept' && primaryAction !== 'complete' && <Fact icon="hourglass-outline" text={waiting} />}
                        {/* A pending proposal says who has to answer it. */}
                        {isProposal && primaryAction === 'waiting' && !!proposalWaitingLabel && (
                            <Fact icon="hourglass-outline" text={proposalWaitingLabel} />
                        )}
                        {proposalDatePassed && <Fact icon="alert-circle-outline" text="La fecha propuesta ya pasó" />}
                    </View>

                    {/* Agreement Responses if multipartite */}
                    {item.agreement_responses && item.agreement_responses.length > 0 && (
                        <View style={styles.sectionBlock}>
                            <Text style={[styles.sectionTitle, { color: colors.textSoft }]}>Respuestas del equipo</Text>
                            <AgreementParticipantsList
                                responses={item.agreement_responses}
                                fallbackParticipants={participants}
                                currentUserId={currentUserId}
                            />
                        </View>
                    )}

                    {/* Next Action if present */}
                    {!!item.next_action && (
                        <View style={[styles.sectionBlock, { backgroundColor: colors.glassRaised, padding: 12, borderRadius: 8 }]}>
                            <Text style={[styles.sectionTitle, { color: colors.textSoft }]}>Próxima acción</Text>
                            <Text style={[styles.bodyText, { color: colors.text }]}>{item.next_action}</Text>
                        </View>
                    )}

                    {/* How it went: written when it is closed or called off. */}
                    {(status === 'resolved' || status === 'cancelled') && !!item.resolution_result && (
                        <View style={[styles.sectionBlock, { backgroundColor: status === 'resolved' ? colors.successTint : colors.glassRaised, padding: 12, borderRadius: 8 }]}>
                            <Text style={[styles.sectionTitle, { color: status === 'resolved' ? colors.success : colors.textSoft }]}>Cómo quedó</Text>
                            <Text style={[styles.bodyText, { color: colors.text }]}>{item.resolution_result}</Text>
                        </View>
                    )}
                </ScrollView>

                {/* One main button; the rest are quiet, and what removes
                    things waits behind «Más opciones». */}
                <View style={styles.footer}>
                    {!isFinished && !isArchived && primaryAction === 'accept' && onConfirmRequest && (
                        <MainButton label="Aceptar" onPress={() => { onClose(); onConfirmRequest(item); }} />
                    )}
                    {!isFinished && !isProposal && !isArchived && primaryAction === 'complete' && onMarkDone && (
                        <MainButton label={item.type === 'meeting' ? 'Se hizo' : 'Listo'} onPress={() => { onClose(); onMarkDone(item.id); }} />
                    )}
                    {isFinished && !isProposal && !isArchived && onReopen && (
                        <MainButton label="Reabrir" onPress={() => { onClose(); onReopen(item.id); }} />
                    )}
                    {!isProposal && isArchived && onRestore && (
                        <MainButton label="Restaurar" onPress={() => { onClose(); onRestore(item.id); }} />
                    )}

                    <View style={styles.quietRow}>
                        {!isFinished && !isProposal && !isArchived && onReschedule && (
                            <QuietButton icon="calendar-outline" label={item.due_at ? 'Cambiar fecha' : 'Poner fecha'} onPress={() => { onClose(); onReschedule(item); }} />
                        )}
                        {canRespond && !isArchived && onReschedule && (
                            <QuietButton icon="calendar-outline" label="Otra fecha" onPress={() => { onClose(); onReschedule(item); }} />
                        )}
                        {!isFinished && !isArchived && onNudge && (
                            <QuietButton icon="notifications-outline" label="Recordarle" onPress={() => { onClose(); onNudge(item); }} />
                        )}
                        {hasConversation && <QuietButton icon="chatbubble-ellipses-outline" label="Ver en chat" onPress={goToChat} />}
                    </View>

                    {hasMore && !moreOpen && (
                        <TouchableOpacity style={styles.moreBtn} onPress={() => setMoreFor(item.id)} accessibilityRole="button">
                            <Text style={styles.moreText}>Más opciones</Text>
                        </TouchableOpacity>
                    )}
                    {hasMore && moreOpen && (
                        <View style={styles.quietRow}>
                            {canRespond && !isArchived && onReject && (
                                <QuietButton icon="close-circle-outline" label="Rechazar" danger onPress={() => { onClose(); onReject(item); }} />
                            )}
                            {canWithdraw && !isArchived && onWithdraw && (
                                <QuietButton icon="close-circle-outline" label="Retirar propuesta" danger onPress={() => { onClose(); onWithdraw(item); }} />
                            )}
                            {/* Cancelar changes its state; Archivar only hides it. */}
                            {!isFinished && !isProposal && !isArchived && onCancel && (
                                <QuietButton icon="trash-outline" label="Cancelar" danger onPress={() => { onClose(); onCancel(item.id); }} />
                            )}
                            {!isProposal && !isArchived && onArchive && (
                                <QuietButton icon="archive-outline" label="Archivar" onPress={() => { onClose(); onArchive(item.id); }} />
                            )}
                        </View>
                    )}
                </View>
            </View>
        </Modal>
    );
}

const styles = themed(() => StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: colors.scrim,
    },
    sheet: {
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        maxHeight: '80%',
        paddingBottom: 32,
        ...sheetSurface,
    },
    handle: {
        alignSelf: 'center',
        width: 36,
        height: 4,
        borderRadius: 2,
        backgroundColor: colors.glassRaised,
        marginTop: 10,
        marginBottom: 8,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 10,
    },
    title: {
        fontSize: 20,
        lineHeight: 26,
        fontFamily: fonts.bold,
        flex: 1,
        marginRight: 10,
    },
    // As tall as what it says; it only scrolls when the sheet is full.
    scroll: { flexGrow: 0, flexShrink: 1 },
    scrollBody: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        gap: 14,
    },
    facts: { gap: 14 },
    fact: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
    factBody: { flex: 1, gap: 1 },
    factText: { fontSize: 15, lineHeight: 21, fontFamily: fonts.medium, color: colors.text },
    factHint: { fontSize: 13.5, fontFamily: fonts.semibold },
    sectionBlock: {
        gap: 6,
    },
    sectionTitle: {
        fontSize: 12,
        fontFamily: fonts.bold,
    },
    bodyText: { fontFamily: fonts.regular,
        fontSize: 14,
        lineHeight: 20,
    },
    footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10 },
    mainBtn: { height: 50, borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    mainBtnText: { fontSize: 16, fontFamily: fonts.bold, color: colors.onAccent },
    quietRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    quietBtn: {
        flexGrow: 1, flexBasis: '45%', minHeight: 46, paddingHorizontal: 12, borderRadius: radius.md,
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.glassRaised,
    },
    quietText: { flexShrink: 1, fontSize: 14, fontFamily: fonts.semibold },
    moreBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
    moreText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.textSoft },
}));
