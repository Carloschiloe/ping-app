import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Modal, Pressable, ScrollView } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns/format';
import { es } from 'date-fns/locale/es';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import type { ChatsTabNavigationProp } from '../navigation/types';
import { AISuggestionModal } from './AISuggestionModal';
import {
    useAcceptCommitment, useRejectCommitment, useUpdateCommitment, useSetActiveOperationCommitment,
    useReopenCommitment,
    useContacts, useCancelCommitment, useRespondToCommitmentProposal, useGroupParticipants,
    useSendConversationMessage,
} from '../api/queries';
import { confirmAction } from '../design/ConfirmDialog';
import { chatReminderText, nudgeTarget, useNudgeRest } from '../utils/chatNudge';
import * as Haptics from 'expo-haptics';
import { normalizeCommitmentStatus } from '../utils/commitmentStatus';
import { getWaitingLabel, isActionCompletedPendingResolution as computeActionCompletedPendingResolution, resolveConversationId, getRejectionReason, getStatusLabel } from '../utils/commitmentDisplay';
import {
    getAgreementSummary,
    type AgreementResponse,
} from '../utils/agreement';
import { getProposalActorPresentation } from '../utils/actorPresentation';
import { AgreementParticipantsList } from './AgreementParticipantsList';
import { getCommitmentPrimaryAction } from '../utils/commitmentPrimaryAction';
import { dayBadge } from './compromisos/dayBadge';
import { RescheduleModal } from './compromisos/RescheduleModal';
import { CloseCommitmentSheet, type CloseOutcome } from './compromisos/CloseCommitmentSheet';
import { useCloseCommitment } from '../hooks/useCloseCommitment';
import { colors, gradients, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { SheetFill, sheetSurface, useSheetBottom } from '../design/Sheet';

interface GroupTaskCardProps {
    commitment: any;
    conversationId?: string;
    groupParticipants?: any[];
    isTimelineNode?: boolean;
    isPast?: boolean;
    conversationMode?: 'chat' | 'operation';
    activeCommitmentId?: string | null;
    hideActions?: boolean;
    onLongPress?: () => void;
}

export default function GroupTaskCard({ 
    commitment, 
    conversationId: manualConversationId,
    groupParticipants = [],
    isTimelineNode = false,
    isPast = false,
    conversationMode = 'chat',
    activeCommitmentId = null,
    hideActions = false,
    onLongPress,
}: GroupTaskCardProps) {
    const queryClient = useQueryClient();
    // V2: conversation_id es la columna real; group_conversation_id se
    // conserva solo como fallback defensivo (alias temporal del backend).
    const conversationId = manualConversationId || resolveConversationId(commitment);
    const { user } = useAuth();
    const { mutate: reopenCommitment } = useReopenCommitment();
    const { mutate: accept } = useAcceptCommitment();
    const { mutate: reject } = useRejectCommitment();
    const { mutateAsync: cancelCommitment, isPending: isCancelling } = useCancelCommitment();
    const { mutateAsync: updateCommitment } = useUpdateCommitment();
    const { mutateAsync: respondToProposal, isPending: isRespondingToProposal } = useRespondToCommitmentProposal();
    const { mutate: setActiveCommitment, isPending: isSettingActiveCommitment } = useSetActiveOperationCommitment(conversationId || '');
    const { data: myContacts } = useContacts();
    const { mutateAsync: sendChatMessage } = useSendConversationMessage(conversationId || '');
    const { resting: nudgeResting, markSent: markNudgeSent } = useNudgeRest(commitment.id);
    const navigation = useNavigation<ChatsTabNavigationProp>();
    const [showActions, setShowActions] = useState(false);
    const detailBottom = useSheetBottom(16);
    const [showClose, setShowClose] = useState(false);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const { close: closeCommitment, isSaving: isClosing } = useCloseCommitment();
    const [showDetails, setShowDetails] = useState(false);
    const [showEditModal, setShowEditModal] = useState(false);
    const [editData, setEditData] = useState<any>(null);
    const { data: detailConversationParticipants = [] } = useGroupParticipants(
        showDetails ? conversationId : null
    );

    const currentUserId = user?.id?.toLowerCase();
    const assignedId = commitment.assigned_to_user_id?.toLowerCase();
    const isOwner = !!currentUserId && commitment.owner_user_id?.toLowerCase() === currentUserId;
    const isEveryone = !commitment.assigned_to_user_id;
    // You are an assignee if it's assigned to you specifically, or if it's for everyone and you're not the owner
    const isAssignee = (!!assignedId && currentUserId === assignedId) || (isEveryone && !isOwner);
    // The person it was given to by name (not "for everyone"): like the
    // creator, they may cancel it once accepted.
    const isExplicitAssignee = !!assignedId && currentUserId === assignedId;
    const isAgreementProposal = commitment._isAgreementProposal === true;
    const agreementResponses: AgreementResponse[] = Array.isArray(commitment.agreement_responses)
        ? commitment.agreement_responses
        : [];
    const currentAgreementResponse = agreementResponses.find(
        (response) => response.participant_user_id?.toLowerCase() === currentUserId
    );
    const agreementSummary = getAgreementSummary(agreementResponses);
    const canRespondToAgreement = isAgreementProposal && currentAgreementResponse?.status === 'pending';

    const status = normalizeCommitmentStatus(commitment.status);
    // V2: 'completed' ya no es un estado (ver utils/commitmentStatus.ts). Lo
    // que antes era "isDone" ahora es "resuelto" (status === 'resolved').
    const isDone = status === 'resolved';
    const isProposed = status === 'proposed';
    const isRejected = status === 'rejected';
    const isCounter = status === 'counter_proposal';
    const isAccepted = status === 'accepted';
    const isCancelled = status === 'cancelled';
    const isReopenable = isRejected || isDone || isCancelled;
    // A new date is answered by the one it waits on, creator or not; never by
    // the one who proposed it.
    const answersNewDate = !isAgreementProposal && getCommitmentPrimaryAction(commitment, user?.id) === 'accept' && isCounter;
    // Parte 10: accion realizada vs asunto resuelto son conceptos
    // independientes — action_completed_at puede existir sin resolved_at.
    const isActionCompletedPendingResolution = computeActionCompletedPendingResolution(commitment);
    const waitingLabel = getWaitingLabel(commitment, user?.id, myContacts || [], groupParticipants);
    const isWaitingOnMe = waitingLabel === 'Te toca a ti';
    // COMMITMENT UX + ACTOR-AWARE SUGGESTIONS (sección 16/19/23 del ticket)
    // — reutiliza el MISMO helper canónico que CommitmentRow.tsx/
    // TodayItemRow.tsx, nunca una cuarta redacción independiente ("Te
    // corresponde responder" vs "Necesita tu respuesta" para el MISMO
    // actor/estado real era exactamente la inconsistencia cross-surface que
    // la sección 23 prohíbe).
    const proposalPresentation = isAgreementProposal ? getProposalActorPresentation(commitment, user?.id) : null;
    const agreementWaitingLabel = proposalPresentation?.statusLabel ?? null;

    const requesterName = commitment.owner?.full_name || (isOwner ? 'Tú' : 'Alguien');
    const assigneeName = (commitment as any)._isEveryoneSummary || !commitment.assigned_to_user_id
        ? 'Todos'
        : (currentUserId === assignedId ? 'Tú' : (commitment.assignee?.full_name || 'Alguien'));

    const dueDateFull = commitment.due_at
        ? format(new Date(commitment.due_at), "dd MMM yyyy · HH:mm", { locale: es }).replace('.', '')
        : null;

    const isMeeting = commitment.type === 'meeting';
    const typeLabel = isMeeting ? 'Reunión' : 'Tarea';
    const isOperationMode = conversationMode === 'operation';
    const isActiveOperation = !!activeCommitmentId && activeCommitmentId === commitment.id;
    const isCompactOperationCard = isOperationMode && isActiveOperation && !isProposed;
    const canSetOperationFocus = !commitment.assigned_to_user_id || currentUserId === assignedId;

    const completionMeta = commitment?.meta?.operational || {};
    const completedAt = completionMeta.completed_at || commitment?.updated_at || commitment?.created_at;
    const completedBy = completionMeta.completed_by_name || assigneeName;
    const completionOutcome = completionMeta.completion_outcome || null;
    const completionNote = completionMeta.completion_note || null;
    const rejectionReason = getRejectionReason(commitment);

    const formatDetailDate = (iso?: string | null) => {
        if (!iso) return 'Sin fecha';
        return format(new Date(iso), "dd MMM yyyy · HH:mm", { locale: es }).replace('.', '');
    };
    // One step to close it, saying how it went.
    const handleCloseSubmit = async (outcome: CloseOutcome, note: string, dueAt: Date | null) => {
        try {
            await closeCommitment(commitment, outcome, note, dueAt);
        } catch {
            Alert.alert('No se pudo guardar', 'Intenta nuevamente.');
            return;
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setShowClose(false);
    };

    const handleCancel = () => {
        Alert.alert(
            `Cancelar ${typeLabel}`,
            `¿Confirmas que quieres cancelar esta ${isMeeting ? 'reunión' : 'tarea'}? Se conservará su historial.`,
            [
                { text: 'Volver', style: 'cancel' },
                {
                    text: 'Sí, cancelar',
                    style: 'destructive',
                    onPress: () => {
                        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                        cancelCommitment({ id: commitment.id }).catch((error) => {
                            console.warn('[Commitment] Cancellation rejected', {
                                message: error instanceof Error ? error.message : 'unknown',
                            });
                            Alert.alert(
                                'No se pudo cancelar',
                                `La ${isMeeting ? 'reunión' : 'tarea'} no fue cancelada. Inténtalo nuevamente.`
                            );
                        });
                    }
                }
            ]
        );
    };

    const handleReopen = () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        reopenCommitment(commitment.id);
    };

    const handleAccept = async () => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        if (isAgreementProposal) {
            try {
                await respondToProposal({ id: commitment.id, decision: 'approve' });
            } catch {
                Alert.alert('No se pudo aprobar', 'La respuesta no fue guardada. Inténtalo nuevamente.');
            }
            return;
        }
        accept(commitment.id, {
            onError: () => Alert.alert('No se pudo aceptar', 'La respuesta no fue guardada. Inténtalo nuevamente.'),
        });
    };

    const handleReject = () => {
        if (isAgreementProposal) {
            Alert.alert(
                `Rechazar ${typeLabel}`,
                'El compromiso no se creará y se conservará el rechazo en el acuerdo.',
                [
                    { text: 'Volver', style: 'cancel' },
                    {
                        text: 'Rechazar',
                        style: 'destructive',
                        onPress: async () => {
                            try {
                                await respondToProposal({ id: commitment.id, decision: 'reject' });
                            } catch {
                                Alert.alert('No se pudo rechazar', 'La respuesta no fue guardada. Inténtalo nuevamente.');
                            }
                        },
                    },
                ]
            );
            return;
        }
        // Alert.prompt only exists on iOS, so on Android this did nothing.
        // The reason is optional for the server; a plain confirmation works
        // on both phones.
        void confirmAction({
            title: `Rechazar ${typeLabel}`,
            message: `${requesterName === 'Tú' ? 'Se' : requesterName} verá que lo rechazaste.`,
            confirmLabel: 'Rechazar',
        }).then((ok) => {
            if (!ok) return;
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            reject({ id: commitment.id, reason: '' }, {
                onError: () => Alert.alert('No se pudo rechazar', 'La respuesta no fue guardada. Inténtalo nuevamente.'),
            });
        });
    };

    const handlePostpone = () => {
        setEditData({ 
            id: commitment.id,
            title: commitment.title,
            dueAt: commitment.due_at,
            type: commitment.type,
            assignedToUserId: commitment.assigned_to_user_id,
            groupConversationId: conversationId
        });
        setShowEditModal(true);
    };

    const handleEdit = () => {
        setEditData({ 
            id: commitment.id,
            title: commitment.title,
            dueAt: commitment.due_at,
            type: commitment.type,
            assignedToUserId: commitment.assigned_to_user_id,
            groupConversationId: conversationId
        });
        setShowEditModal(true);
    };

    const onConfirmEdit = async () => {
        if (!editData) return;
        try {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

            if (isAgreementProposal) {
                await respondToProposal({
                    id: commitment.id,
                    decision: 'counter_propose',
                    proposedDueAt: editData.dueAt,
                });
                setShowEditModal(false);
                setEditData(null);
                return;
            }
            
            // Map camelCase to snake_case for API
            const payload = {
                title: editData.title,
                due_at: editData.dueAt,
                assigned_to_user_id: editData.assignedToUserId
            };

            await updateCommitment({ 
                id: commitment.id, 
                data: payload 
            });
            
            // Force refresh of messages to show system message with the NEW time
            if (conversationId) {
                queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
            }
            setShowEditModal(false);
            setEditData(null);
        } catch (err) {
            console.error('[GroupTaskCard] Edit confirm failed', err);
        }
    };

    // Parte 15: solo se muestra si hay tanto mensaje de origen como
    // conversacion — sin ambos, el compromiso debe seguir siendo utilizable
    // sin este boton.
    const canViewOriginConversation = !!commitment.message_id && !!conversationId;
    const handleViewConversation = () => {
        if (!canViewOriginConversation) return;
        setShowDetails(false);
        navigation.navigate('Chats', {
            screen: 'Chat',
            params: {
                conversationId,
                isGroup: true,
                otherUser: null,
                groupMetadata: { id: conversationId, name: null, avatar_url: null },
                mode: conversationMode,
                scrollToMessageId: commitment.message_id,
                commitmentId: commitment.id,
                commitmentTitle: commitment.title,
            },
        });
    };

    const handleSetActiveCommitment = (nextCommitmentId: string | null) => {
        if (!conversationId) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setActiveCommitment(nextCommitmentId);
    };

    const getStatusInfo = () => {
        if (isAgreementProposal) {
            if (agreementSummary.rejected > 0) {
                return { label: 'Rechazado', color: colors.danger, bg: colors.dangerTint };
            }
            if (agreementSummary.counterProposed > 0 && agreementSummary.pending > 0) {
                return { label: 'Nuevo horario', color: colors.accentBright, bg: colors.accentTint };
            }
            return { label: agreementSummary.label, color: colors.warning, bg: colors.warningTint };
        }
        const label = getStatusLabel(status);
        if (isDone) return { label, color: colors.success, bg: colors.successTint };
        if (isCancelled) return { label, color: colors.textFaint, bg: colors.glassRaised };
        if (isRejected) return { label, color: colors.danger, bg: colors.dangerTint };
        if (isProposed) return { label, color: colors.warning, bg: colors.warningTint };
        if (isCounter) return { label, color: colors.accentBright, bg: colors.accentTint };
        return { label, color: colors.accentBright, bg: colors.accentTint };
    };

    const statusInfo = getStatusInfo();

    // Compact card: the day on the left (same badge as Hoy), the title, and
    // one quiet line with who it is for and what it is waiting on. Finished,
    // cancelled and rejected items fade so they never compete with the chat.
    const isFinished = isDone || isCancelled || isRejected;
    const badge = dayBadge(commitment.due_at);
    const assigneeShort = assigneeName === 'Tú' ? 'ti' : assigneeName === 'Todos' ? 'todos' : assigneeName;
    const hint = isFinished
        ? null
        : isActionCompletedPendingResolution
            ? 'Acción realizada · falta cerrar'
            : (agreementWaitingLabel || waitingLabel || (!isAccepted ? statusInfo.label : null));
    const hintIsMine = canRespondToAgreement || isWaitingOnMe;
    const metaParts = [isMeeting ? 'Reunión' : null, `Para ${assigneeShort}`].filter(Boolean).join(' · ');
    // Something without a date can get one right here, like in Hoy. On a
    // shared proposal any participant may propose the date, even after
    // approving: the others are then asked again.
    const canSetDate = !commitment.due_at && !isFinished && !hideActions && !isCompactOperationCard
        && (isAgreementProposal ? !!currentAgreementResponse : isOwner);
    const handleSaveDate = async (id: string, newDateIso: string) => {
        try {
            if (isAgreementProposal) {
                await respondToProposal({ id, decision: 'counter_propose', proposedDueAt: newDateIso });
            } else {
                await updateCommitment({ id, data: { due_at: newDateIso } });
            }
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            if (conversationId) {
                queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
            }
        } catch {
            Alert.alert('No se pudo poner la fecha', 'Intenta nuevamente.');
        }
    };
    // Waiting on someone else: a friendly reminder goes into this same chat.
    const nudge = !hideActions && !isCompactOperationCard && conversationId ? nudgeTarget(commitment, user?.id) : null;
    const handleNudge = async () => {
        if (!nudge) return;
        const text = chatReminderText(commitment, nudge);
        const ok = await confirmAction({ title: 'Enviar recordatorio', message: text, confirmLabel: 'Enviar', destructive: false });
        if (!ok) return;
        try {
            await sendChatMessage({ text, client_message_id: `nudge-${commitment.id}-${Date.now()}` });
            markNudgeSent();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch {
            Alert.alert('No se pudo enviar el recordatorio', 'Intenta nuevamente.');
        }
    };
    const canOpenMenu = !hideActions && !isCompactOperationCard && (!isFinished || (isReopenable && (isOwner || isAssignee)));
    // When it is waiting on this person's answer, the answers sit on the
    // card itself instead of hiding behind the three dots.
    const canAnswerHere = !hideActions && !isCompactOperationCard && !isFinished
        && ((isAgreementProposal && canRespondToAgreement) || (!isAgreementProposal && isExplicitAssignee && isProposed) || answersNewDate);
    const canSuggestOtherDate = canAnswerHere && isAgreementProposal;
    const proposerLine = canAnswerHere && requesterName !== 'Tú' && requesterName !== 'Alguien'
        ? `${requesterName} te propone ${isMeeting ? 'una reunión' : 'esto'}`
        : canAnswerHere ? 'Espera tu respuesta' : null;

    return (
        <TouchableOpacity
            activeOpacity={0.92}
            onPress={() => setShowDetails(true)}
            onLongPress={onLongPress}
            accessibilityRole="button"
            accessibilityLabel={`${typeLabel}: ${commitment.title}`}
            style={[
            styles.cardContainer,
            { backgroundColor: colors.bubbleThem, borderColor: colors.bubbleEdge },
            isTimelineNode && styles.timelineCard,
            (isFinished || isPast) && styles.cardFinished,
            canAnswerHere && styles.cardAwaiting,
        ]}
        >
            {!!proposerLine && (
                <View style={styles.proposerRow}>
                    <Ionicons name="person-circle-outline" size={15} color={colors.accentBright} />
                    <Text style={styles.proposerText} numberOfLines={1}>{proposerLine}</Text>
                </View>
            )}
            {canSetDate ? (
                <TouchableOpacity
                    onPress={() => setShowDatePicker(true)}
                    style={[styles.dayBadge, { backgroundColor: colors.accentTint }]}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel="Poner fecha"
                >
                    <Ionicons name="calendar-outline" size={15} color={colors.accentBright} />
                    <Text style={[styles.dayBadgeDetail, { color: colors.accentBright, textAlign: 'center' }]} numberOfLines={2}>Poner fecha</Text>
                </TouchableOpacity>
            ) : (
                <View style={[styles.dayBadge, { backgroundColor: colors.glassRaised }]}>
                    <Text style={[styles.dayBadgeDay, { color: colors.text }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{badge.day}</Text>
                    {!!badge.detail && (
                        <Text style={[styles.dayBadgeDetail, { color: colors.textFaint }]} numberOfLines={1} maxFontSizeMultiplier={1.1}>{badge.detail}</Text>
                    )}
                </View>
            )}

            <View style={styles.mainContent}>
                <Text
                    style={[
                        styles.taskTitle,
                        { color: colors.text },
                        (isCancelled || isRejected) && styles.textStruck,
                    ]}
                    numberOfLines={1}
                >
                    {commitment.title}
                </Text>
                <Text style={[styles.metaLine, { color: colors.textFaint }]} numberOfLines={1}>
                    {metaParts}
                    {isFinished && (
                        <Text style={{ color: statusInfo.color, fontFamily: fonts.bold }}>{` · ${statusInfo.label}`}</Text>
                    )}
                    {!!hint && (
                        <Text style={{ color: hintIsMine ? colors.accentBright : colors.textFaint, fontWeight: hintIsMine ? '700' : '500' }}>{` · ${hint}`}</Text>
                    )}
                    {isActiveOperation && (
                        <Text style={{ color: colors.accentBright, fontFamily: fonts.bold }}>{' · En operación'}</Text>
                    )}
                </Text>
                {!!nudge && (
                    nudgeResting ? (
                        <View style={styles.nudgeSent}>
                            <Ionicons name="checkmark" size={13} color={colors.textFaint} />
                            <Text style={[styles.nudgeText, { color: colors.textFaint }]}>Recordatorio enviado</Text>
                        </View>
                    ) : (
                        <TouchableOpacity
                            onPress={handleNudge}
                            style={styles.nudgeBtn}
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                            accessibilityRole="button"
                            accessibilityLabel="Recordarle"
                        >
                            <Ionicons name="notifications-outline" size={13} color={colors.accentBright} />
                            <Text style={[styles.nudgeText, { color: colors.accentBright }]}>Recordarle</Text>
                        </TouchableOpacity>
                    )
                )}
            </View>

            {canOpenMenu && (
                <TouchableOpacity
                    onPress={() => setShowActions(true)}
                    style={styles.moreBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    accessibilityRole="button"
                    accessibilityLabel="Acciones de la tarea"
                >
                    <Ionicons name="ellipsis-vertical" size={18} color={colors.textFaint} />
                </TouchableOpacity>
            )}

            {canAnswerHere && (
                <View style={styles.answerRow}>
                    <TouchableOpacity
                        style={[styles.answerBtn, styles.answerBtnPrimary]}
                        onPress={handleAccept}
                        disabled={isRespondingToProposal}
                        accessibilityRole="button"
                        accessibilityLabel={`Aceptar ${commitment.title}`}
                    >
                        <Ionicons name="checkmark" size={16} color={colors.onAccent} />
                        <Text style={[styles.answerText, { color: colors.onAccent }]}>Aceptar</Text>
                    </TouchableOpacity>
                    {canSuggestOtherDate && (
                        <TouchableOpacity
                            style={styles.answerBtn}
                            onPress={handlePostpone}
                            disabled={isRespondingToProposal}
                            accessibilityRole="button"
                            accessibilityLabel="Proponer otra fecha"
                        >
                            <Ionicons name="time-outline" size={16} color={colors.accentBright} />
                            <Text style={styles.answerText}>Otra fecha</Text>
                        </TouchableOpacity>
                    )}
                    {!(answersNewDate && isOwner) && <TouchableOpacity
                        style={styles.answerBtn}
                        onPress={handleReject}
                        disabled={isRespondingToProposal}
                        accessibilityRole="button"
                        accessibilityLabel={`Rechazar ${commitment.title}`}
                    >
                        <Ionicons name="close" size={16} color={colors.textSoft} />
                        <Text style={[styles.answerText, { color: colors.textSoft }]}>Rechazar</Text>
                    </TouchableOpacity>}
                </View>
            )}

            {/* Actions Modal */}
            {!hideActions && (
                <Modal
                    visible={showActions}
                    transparent
                    animationType="fade"
                    onRequestClose={() => setShowActions(false)}
                >
                    <Pressable style={styles.modalOverlay} onPress={() => setShowActions(false)}>
                        <View style={styles.actionMenu}>
                            <SheetFill />
                            <Text style={[styles.actionMenuTitle]}>{commitment.title}</Text>

                        {((isAgreementProposal && canRespondToAgreement) || (!isAgreementProposal && isAssignee && isProposed) || answersNewDate) && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); handleAccept(); }}
                                disabled={isRespondingToProposal}
                            >
                                <Ionicons name={isMeeting ? "calendar" : "checkmark-circle"} size={24} color={colors.success} />
                                <Text style={[styles.menuItemText]}>
                                    {isAgreementProposal ? 'Aprobar propuesta' : `Aceptar ${typeLabel}`}
                                </Text>
                            </TouchableOpacity>
                        )}

                        {!isAgreementProposal && (isAssignee || isOwner) && !isDone && !isRejected && !isCancelled && !isProposed && !isOperationMode && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); setShowClose(true); }}
                            >
                                <Ionicons name="checkmark-circle" size={24} color={colors.success} />
                                <Text style={[styles.menuItemText]}>{isMeeting ? 'Se hizo' : 'Listo'}</Text>
                            </TouchableOpacity>
                        )}

                        {!isAgreementProposal && (isOwner || isExplicitAssignee) && !isDone && !isRejected && !isCancelled && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); handleCancel(); }}
                            >
                                <Ionicons name="ban" size={24} color={colors.textFaint} />
                                <Text style={[styles.menuItemText]}>Cancelar {typeLabel}</Text>
                            </TouchableOpacity>
                        )}

                        {!isAgreementProposal && isReopenable && (isOwner || isAssignee) && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); handleReopen(); }}
                            >
                                <Ionicons name="refresh" size={24} color={colors.accentBright} />
                                <Text style={[styles.menuItemText]}>Reabrir</Text>
                            </TouchableOpacity>
                        )}

                        {!isAgreementProposal && isOwner && !isDone && !isRejected && !isCancelled && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); handleEdit(); }}
                            >
                                <Ionicons name="create" size={24} color={colors.accentBright} />
                                <Text style={[styles.menuItemText]}>Editar {typeLabel}</Text>
                            </TouchableOpacity>
                        )}

                        {/*
                            PARTICIPANT VISIBILITY + ACTOR PERMISSIONS — cierre de raíz
                            (root cause confirmado por auditoría real): `handlePostpone`
                            (abajo) es LITERALMENTE el mismo handler que `handleEdit` --
                            ambos abren el mismo AISuggestionModal con `isEditing=true`
                            para un commitment plano (isAgreementProposal=false), y
                            `onConfirmEdit` envía SIEMPRE title+due_at+assigned_to_user_id
                            juntos (un payload de EDICIÓN genérica, nunca una transición
                            de lifecycle acotada) a `updateCommitment` -- que el backend
                            (commitment.service.ts#editCommitment, doblemente forzado por
                            la RPC `apply_commitment_transition_with_evidence`) sólo
                            permite al OWNER real, nunca a un mero assignee/participante
                            (ni siquiera al asignado explícito, mucho menos a cualquiera
                            incluido sólo por el carve-out "para todos" de `isAssignee`).
                            Antes este ítem se ofrecía también a `isAssignee`, dejando a
                            un participante no-creador (ej. Alejandra sobre un
                            commitment "para todos" que Carlos escribió) abrir un flujo
                            de edición que el backend iba a rechazar de todas formas --
                            nunca fue una "contrapropuesta" real. Restringido a `isOwner`
                            para que el único caso NO-agreement que se ofrece sea el que
                            realmente puede tener éxito. Una contrapropuesta real de un
                            participante existe SÓLO para `commitment_proposals`
                            compartidas (`canRespondToAgreement`, arriba), vía su propia
                            fila de respuesta -- eso nunca cambia.
                        */}
                        {((isAgreementProposal && canRespondToAgreement) || (!isAgreementProposal && isOwner && !isMeeting && (isProposed || isCounter || isAccepted))) && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderBottomWidth: 1, borderBottomColor: colors.separator }]}
                                onPress={() => { setShowActions(false); handlePostpone(); }}
                            >
                                <Ionicons name="time" size={24} color={colors.accentBright} />
                                <Text style={[styles.menuItemText]}>
                                    {isAgreementProposal ? 'Sugerir otro horario' : 'Reprogramar fecha'}
                                </Text>
                            </TouchableOpacity>
                        )}

                        {((isAgreementProposal && canRespondToAgreement) || (!isAgreementProposal && isAssignee && (isProposed || isCounter))) && (
                            <TouchableOpacity
                                style={styles.menuItem}
                                onPress={() => { setShowActions(false); handleReject(); }}
                                disabled={isRespondingToProposal}
                            >
                                <Ionicons name="close-circle" size={24} color={colors.danger} />
                                <Text style={[styles.menuItemText, { color: colors.danger }]}>Rechazar</Text>
                            </TouchableOpacity>
                        )}

                        {!isAgreementProposal && isOperationMode && !isRejected && !isDone && canSetOperationFocus && isAccepted && (
                            <TouchableOpacity
                                style={[styles.menuItem, { borderTopWidth: 1, borderTopColor: colors.separator }]}
                                onPress={() => {
                                    setShowActions(false);
                                    handleSetActiveCommitment(isActiveOperation ? null : commitment.id);
                                }}
                                disabled={isSettingActiveCommitment}
                            >
                                <Ionicons name={isActiveOperation ? 'close-circle' : 'flash'} size={24} color={colors.accentBright} />
                                <Text style={[styles.menuItemText, { color: colors.accentBright }]}>
                                    {isActiveOperation ? 'Quitar de operación' : 'Poner en curso'}
                                </Text>
                            </TouchableOpacity>
                        )}

                            <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowActions(false)}>
                                <Text style={[styles.cancelBtnText]}>Cancelar</Text>
                            </TouchableOpacity>
                        </View>
                    </Pressable>
                </Modal>
            )}

            <CloseCommitmentSheet
                item={showClose ? commitment : null}
                canCancel={isOwner || isAssignee}
                inModal
                isSaving={isClosing}
                onClose={() => setShowClose(false)}
                onSubmit={handleCloseSubmit}
            />

            <RescheduleModal
                item={showDatePicker ? commitment : null}
                onClose={() => setShowDatePicker(false)}
                onSaveDate={handleSaveDate}
            />

            {/* Edit/Postpone Modal Wrapper */}
            {editData && (
                <View style={{ position: 'absolute' }}>
                    <AISuggestionModal
                        visible={showEditModal}
                        isEditing={!isAgreementProposal}
                        isCounterProposal={isAgreementProposal}
                        suggestionData={editData}
                        user={user}
                        isGroup={true}
                        groupParticipants={groupParticipants}
                        avatarColor={(str: string) => {
                            // Simple hash for consistent colors
                            let hash = 0;
                            for (let i = 0; i < str.length; i++) {
                                hash = str.charCodeAt(i) + ((hash << 5) - hash);
                            }
                            const palette = gradients.avatar.map(([top]) => top);
                            return palette[Math.abs(hash) % palette.length];
                        }}
                        onClose={() => {
                            setShowEditModal(false);
                            setEditData(null);
                        }}
                        onUpdateData={setEditData}
                        onConfirm={onConfirmEdit}
                        isCancelling={isCancelling}
                        onCancel={isAgreementProposal ? undefined : async (reason?: string) => {
                            try {
                                await cancelCommitment({ id: commitment.id, reason });
                                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                                if (conversationId) {
                                    queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
                                }
                                setShowEditModal(false);
                                setEditData(null);
                            } catch (error) {
                                console.warn('[Commitment] Cancellation rejected', {
                                    message: error instanceof Error ? error.message : 'unknown',
                                });
                                Alert.alert(
                                    'No se pudo cancelar',
                                    `La ${isMeeting ? 'reunión' : 'tarea'} no fue cancelada. Inténtalo nuevamente.`
                                );
                                throw error;
                            }
                        }}
                    />
                </View>
            )}
            <Modal visible={showDetails} transparent animationType="slide" onRequestClose={() => setShowDetails(false)}>
                <Pressable style={styles.detailOverlay} onPress={() => setShowDetails(false)} />
                <View style={[styles.detailSheet, { paddingBottom: detailBottom }]}>
                    <SheetFill />
                    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.detailContent}>
                    <View style={styles.detailHeader}>
                        <Text style={[styles.detailTitle]} numberOfLines={2}>{commitment.title}</Text>
                        <TouchableOpacity onPress={() => setShowDetails(false)} hitSlop={12} accessibilityRole="button" accessibilityLabel="Cerrar">
                            <Ionicons name="close" size={22} color={colors.textFaint} />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.detailRow}>
                        <Text style={[styles.detailLabel]}>Estado</Text>
                        <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
                            <Text style={[styles.statusBadgeText, { color: statusInfo.color }]}> 
                                {statusInfo.label}
                            </Text>
                        </View>
                    </View>

                    <View style={styles.detailRow}>
                        <Text style={[styles.detailLabel]}>Responsable</Text>
                        <Text style={[styles.detailValue]}>
                            {commitment.counterparty_contact_id
                                ? ((myContacts || []).find((c: any) => c.id === commitment.counterparty_contact_id)?.display_name || 'Contacto externo')
                                : assigneeName}
                        </Text>
                    </View>

                    <View style={styles.detailRow}>
                        <Text style={[styles.detailLabel]}>Fecha</Text>
                        {canSetDate ? (
                            <TouchableOpacity
                                onPress={() => { setShowDetails(false); setShowDatePicker(true); }}
                                style={styles.detailDateBtn}
                                accessibilityRole="button"
                                accessibilityLabel="Poner fecha"
                            >
                                <Ionicons name="calendar-outline" size={15} color={colors.accentBright} />
                                <Text style={[styles.detailValue, { color: colors.accentBright }]}>Poner fecha</Text>
                            </TouchableOpacity>
                        ) : (
                            <Text style={[styles.detailValue]}>{dueDateFull || 'Sin fecha'}</Text>
                        )}
                    </View>

                    <AgreementParticipantsList
                        responses={agreementResponses}
                        fallbackParticipants={
                            detailConversationParticipants.length > 0
                                ? detailConversationParticipants
                                : groupParticipants
                        }
                        currentUserId={user?.id}
                    />

                    {isCounter && commitment.proposed_due_at && (
                        <View style={styles.detailRow}>
                            <Text style={[styles.detailLabel]}>Fecha propuesta</Text>
                            <Text style={[styles.detailValue]}>{formatDetailDate(commitment.proposed_due_at)}</Text>
                        </View>
                    )}

                    {!isDone && !isRejected && !isCancelled && waitingLabel && (
                        <View style={styles.detailRow}>
                            <Text style={[styles.detailLabel]}>Seguimiento</Text>
                            <Text style={[styles.detailValue]}>{waitingLabel}</Text>
                        </View>
                    )}

                    {commitment.next_action && (
                        <View style={styles.detailRowBlock}>
                            <Text style={[styles.detailLabel]}>Próxima acción</Text>
                            <Text style={[styles.detailValue]}>{commitment.next_action}</Text>
                        </View>
                    )}

                    {commitment.follow_up_at && (
                        <View style={styles.detailRow}>
                            <Text style={[styles.detailLabel]}>Seguimiento programado</Text>
                            <Text style={[styles.detailValue]}>{formatDetailDate(commitment.follow_up_at)}</Text>
                        </View>
                    )}

                    {commitment.action_completed_at && (
                        <View style={styles.detailRow}>
                            <Text style={[styles.detailLabel]}>Acción realizada</Text>
                            <Text style={[styles.detailValue]}>{formatDetailDate(commitment.action_completed_at)}</Text>
                        </View>
                    )}

                    {isDone && (
                        <>
                            <View style={styles.detailRow}>
                                <Text style={[styles.detailLabel]}>Completado por</Text>
                                <Text style={[styles.detailValue]}>{completedBy}</Text>
                            </View>
                            <View style={styles.detailRow}>
                                <Text style={[styles.detailLabel]}>Resuelto</Text>
                                <Text style={[styles.detailValue]}>{formatDetailDate(commitment.resolved_at || completedAt)}</Text>
                            </View>
                        </>
                    )}

                    {isRejected && rejectionReason && (
                        <View style={styles.detailRowBlock}>
                            <Text style={[styles.detailLabel]}>Motivo</Text>
                            <Text style={[styles.detailValue]}>{rejectionReason}</Text>
                        </View>
                    )}

                    {(isDone || isCancelled) && !!commitment.resolution_result && (
                        <View style={styles.detailRowBlock}>
                            <Text style={[styles.detailLabel]}>Cómo quedó</Text>
                            <Text style={[styles.detailValue]}>{commitment.resolution_result}</Text>
                        </View>
                    )}

                    {completionOutcome && (
                        <View style={styles.detailRowBlock}>
                            <Text style={[styles.detailLabel]}>Resultado</Text>
                            <Text style={[styles.detailValue]}>{completionOutcome.replace('_', ' ')}</Text>
                        </View>
                    )}

                    {completionNote && (
                        <View style={styles.detailRowBlock}>
                            <Text style={[styles.detailLabel]}>Observación</Text>
                            <Text style={[styles.detailValue]}>{completionNote}</Text>
                        </View>
                    )}

                    {canViewOriginConversation && (
                        <TouchableOpacity style={styles.viewConversationBtn} onPress={handleViewConversation}>
                            <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.accentBright} />
                            <Text style={styles.viewConversationBtnText}>Ver conversación</Text>
                        </TouchableOpacity>
                    )}
                    </ScrollView>
                </View>
            </Modal>
        </TouchableOpacity>
    );
}

const styles = themed(() => StyleSheet.create({
    cardContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderRadius: 22,
        paddingVertical: 10,
        paddingHorizontal: 11,
        marginVertical: 5,
        borderWidth: 1,
    },
    cardFinished: { opacity: 0.55 },
    // Waiting on this person: blue edge, and the card wraps so the
    // "who proposes" line and the answer buttons take full rows.
    cardAwaiting: { flexWrap: 'wrap', borderColor: colors.accent, borderWidth: 1.5 },
    proposerRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 2 },
    proposerText: { flex: 1, fontFamily: fonts.semibold, fontSize: 12.5, color: colors.accentBright },
    answerRow: { width: '100%', flexDirection: 'row', gap: 8, marginTop: 6 },
    answerBtn: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        paddingVertical: 9,
        borderRadius: 999,
        backgroundColor: colors.glassRaised,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.glassBorder,
    },
    answerBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
    answerText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accentBright },
    detailDateBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.accentTint },
    dayBadge: { width: 54, borderRadius: 14, paddingVertical: 6, alignItems: 'center' },
    dayBadgeDay: { fontSize: 12, fontFamily: fonts.extrabold, textTransform: 'capitalize' },
    dayBadgeDetail: { fontSize: 10.5, fontFamily: fonts.semibold, marginTop: 1 },
    textStruck: { textDecorationLine: 'line-through' },
    metaLine: { fontFamily: fonts.regular, fontSize: 12, marginTop: 2 },
    nudgeBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 4,
        marginTop: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: colors.accentTint,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.accent,
    },
    nudgeSent: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
    nudgeText: { fontFamily: fonts.semibold, fontSize: 12 },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
    statusBadgeText: { fontSize: 11.5, fontFamily: fonts.semibold },
    timelineCard: {
        marginLeft: 0, 
    },
    mainContent: {
        flex: 1,
        justifyContent: 'center',
    },
    taskTitle: { fontSize: 14.5, fontFamily: fonts.bold },
    moreBtn: {
        padding: 4,
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: colors.scrim,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    actionMenu: {
        width: '100%',
        borderRadius: 24,
        padding: 24,
        alignItems: 'stretch',
        ...sheetSurface,
    },
    actionMenuTitle: {
        fontSize: 18,
        fontFamily: fonts.extrabold,
        color: colors.text,
        marginBottom: 20,
        textAlign: 'center',
    },
    menuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 16,
        gap: 12,
    },
    menuItemText: {
        fontSize: 16,
        fontFamily: fonts.semibold,
        color: colors.text,
    },
    cancelBtn: {
        marginTop: 15,
        paddingVertical: 12,
        alignItems: 'center',
    },
    cancelBtnText: {
        fontSize: 15,
        fontFamily: fonts.bold,
        color: colors.textFaint,
    },
    detailOverlay: {
        flex: 1,
        backgroundColor: colors.scrim,
    },
    detailSheet: {
        maxHeight: '82%',
        padding: 16,
        borderTopLeftRadius: 26,
        borderTopRightRadius: 26,
        ...sheetSurface,
    },
    detailContent: {
        paddingBottom: 8,
    },
    detailHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        marginBottom: 12,
    },
    detailTitle: {
        flex: 1,
        fontSize: 16,
        fontFamily: fonts.extrabold,
        color: colors.text,
    },
    detailRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        marginBottom: 10,
    },
    detailRowBlock: {
        marginBottom: 10,
    },
    detailLabel: {
        fontSize: 12,
        fontFamily: fonts.bold,
        color: colors.textFaint,
    },
    detailValue: {
        fontSize: 13,
        fontFamily: fonts.semibold,
        color: colors.text,
    },
    agreementSection: {
        marginBottom: 12,
        gap: 8,
    },
    agreementParticipantRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
        paddingVertical: 5,
    },
    agreementParticipantInfo: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
    },
    agreementParticipantCopy: {
        flex: 1,
    },
    agreementParticipantName: {
        fontSize: 13,
        fontFamily: fonts.bold,
        color: colors.text,
    },
    agreementParticipantDate: { fontFamily: fonts.regular,
        marginTop: 2,
        fontSize: 11,
        color: colors.textFaint,
    },
    agreementResponseBadge: {
        maxWidth: '48%',
        borderRadius: 999,
        paddingHorizontal: 9,
        paddingVertical: 4,
    },
    agreementResponseBadgeText: {
        fontSize: 10,
        fontFamily: fonts.extrabold,
        textAlign: 'center',
    },
    viewConversationBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        marginTop: 10,
        paddingVertical: 12,
        borderRadius: 12,
        backgroundColor: colors.accentTint,
    },
    viewConversationBtnText: {
        color: colors.accentBright,
        fontFamily: fonts.bold,
        fontSize: 14,
    },
}));
