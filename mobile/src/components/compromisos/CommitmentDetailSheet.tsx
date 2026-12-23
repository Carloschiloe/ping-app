import React from 'react';
import { View, Text, Modal, TouchableOpacity, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { normalizeCommitmentStatus } from '../../utils/commitmentStatus';
import { resolveConversationId, canViewOriginConversation, getWaitingLabel, isProposalDatePassed, getStatusLabel } from '../../utils/commitmentDisplay';
import { getCommitmentPrimaryAction } from '../../utils/commitmentPrimaryAction';
import { getProposalWaitingLabel } from '../../utils/agreement';
import { AgreementParticipantsList } from '../AgreementParticipantsList';
import { useNavigation } from '@react-navigation/native';
import type { ChatsTabNavigationProp } from '../../navigation/types';
import { colors, radius } from '../../design/tokens';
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
}

function formatDetailDate(iso?: string | null) {
    if (!iso) return 'Sin fecha asignada';
    return format(new Date(iso), "eeee d 'de' MMMM yyyy · HH:mm", { locale: es });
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
}: CommitmentDetailSheetProps) {
    const navigation = useNavigation<ChatsTabNavigationProp>();
    const paddingBottom = useSheetBottom(32);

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
                    <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
                        {item.title}
                    </Text>
                    <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} accessibilityRole="button" accessibilityLabel="Cerrar">
                        <Ionicons name="close" size={22} color={colors.textSoft} />
                    </TouchableOpacity>
                </View>

                <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scrollBody} showsVerticalScrollIndicator={false}>
                    {/* Meta Grid */}
                    <View style={[styles.metaBlock, { backgroundColor: colors.glassRaised, borderColor: colors.glassBorder }]}>
                        <View style={styles.metaRow}>
                            <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Estado</Text>
                            <Text style={[styles.metaValue, { color: colors.accentBright }]}>{getStatusLabel(status)}</Text>
                        </View>
                        <View style={styles.metaRow}>
                            <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Fecha</Text>
                            <Text style={[styles.metaValue, { color: colors.text }]}>{formatDetailDate(item.due_at)}</Text>
                        </View>
                        {status === 'counter_proposal' && !!item.proposed_due_at && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Nueva fecha propuesta</Text>
                                <Text style={[styles.metaValue, { color: colors.warning }]}>{formatDetailDate(item.proposed_due_at)}</Text>
                            </View>
                        )}
                        {item.owner?.full_name && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Creador</Text>
                                <Text style={[styles.metaValue, { color: colors.text }]}>{item.owner.full_name}</Text>
                            </View>
                        )}
                        {item.assignee?.full_name && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Responsable</Text>
                                <Text style={[styles.metaValue, { color: colors.text }]}>{item.assignee.full_name}</Text>
                            </View>
                        )}
                        {!!waiting && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Seguimiento</Text>
                                <Text style={[styles.metaValue, { color: colors.warning }]}>{waiting}</Text>
                            </View>
                        )}
                        {/* M-1H v5 (sección 17): una commitment_proposal pendiente
                            muestra a quién le corresponde responder -- nunca se
                            confunde con "Seguimiento" de un commitment ya activo. */}
                        {isProposal && primaryAction === 'waiting' && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Esperando</Text>
                                <Text style={[styles.metaValue, { color: colors.warning }]}>{proposalWaitingLabel}</Text>
                            </View>
                        )}
                        {proposalDatePassed && (
                            <View style={styles.metaRow}>
                                <Text style={[styles.metaLabel, { color: colors.textSoft }]}>Nota</Text>
                                <Text style={[styles.metaValue, { color: colors.warning }]}>La fecha propuesta ya pasó</Text>
                            </View>
                        )}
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

                {/* Actions Footer */}
                <View style={[styles.footer, { borderTopColor: colors.glassBorder }]}>
                    {hasConversation && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.glassRaised }]} onPress={goToChat}>
                            <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.accentBright} />
                            <Text style={[styles.actionBtnText, { color: colors.accentBright }]}>Ver en chat</Text>
                        </TouchableOpacity>
                    )}

                    {/* M-1H v5 (sección 17, regla principal): Reprogramar/Completar/
                        Archivar son transiciones de un commitment YA activo --
                        nunca se ofrecen para una commitment_proposal pendiente,
                        sea cual sea su status derivado o fecha.
                        PING — ARCHIVE LIFECYCLE COMPLETION: !isArchived añadido
                        a cada guard de mutación de este footer -- un commitment
                        archivado (activo, resuelto o cancelado) sólo ofrece
                        Ver en chat/Restaurar, nunca estas acciones. */}
                    {!isFinished && !isArchived && onNudge && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accentTint }]} onPress={() => { onClose(); onNudge(item); }}>
                            <Ionicons name="notifications-outline" size={16} color={colors.accentBright} />
                            <Text style={[styles.actionBtnText, { color: colors.accentBright }]}>Recordarle</Text>
                        </TouchableOpacity>
                    )}

                    {!isFinished && !isProposal && !isArchived && onReschedule && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.glassRaised }]} onPress={() => { onClose(); onReschedule(item); }}>
                            <Ionicons name="calendar-outline" size={16} color={colors.accentBright} />
                            <Text style={[styles.actionBtnText, { color: colors.accentBright }]}>{item.due_at ? 'Cambiar fecha' : 'Poner fecha'}</Text>
                        </TouchableOpacity>
                    )}

                    {!isFinished && !isArchived && primaryAction === 'accept' && onConfirmRequest && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={() => { onClose(); onConfirmRequest(item); }}>
                            <Ionicons name="checkmark" size={16} color={colors.onAccent} />
                            <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>{isProposal ? 'Aceptar' : 'Confirmar'}</Text>
                        </TouchableOpacity>
                    )}

                    {!isFinished && !isProposal && !isArchived && primaryAction === 'complete' && onMarkDone && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={() => { onClose(); onMarkDone(item.id); }}>
                            <Ionicons name="checkmark" size={16} color={colors.onAccent} />
                            <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>{item.type === 'meeting' ? 'Se hizo' : 'Listo'}</Text>
                        </TouchableOpacity>
                    )}

                    {/* PING — ARCHIVE LIFECYCLE COMPLETION: Reabrir requires
                        the item to be visible (!isArchived) -- restoring
                        first is the only path back to visibility; it never
                        reopens on its own (status stays identical). */}
                    {isFinished && !isProposal && !isArchived && onReopen && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={() => { onClose(); onReopen(item.id); }}>
                            <Ionicons name="refresh-outline" size={16} color={colors.onAccent} />
                            <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>Reabrir</Text>
                        </TouchableOpacity>
                    )}

                    {/* PING — CANCELAR/ARCHIVAR LABEL MISMATCH FIX: onCancel is the
                        SAME prop CommitmentRow.tsx wires to useCancelCommitment
                        (POST /commitments/:id/cancel, status -> cancelled) --
                        never the real archive_commitment_with_evidence RPC
                        (status unchanged, only archived_at set, reached instead
                        via CommitmentDetailSheet's own deletion/archive flow
                        elsewhere). This button was labeled "Archivar" while
                        performing a cancel -- the wrong lifecycle transition
                        name for what actually happens. Label now matches
                        CommitmentRow.tsx's own established "Cancelar" wording
                        for the identical onCancel action; the endpoint/behavior
                        itself is unchanged. */}
                    {!isFinished && !isProposal && !isArchived && onCancel && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.dangerTint }]} onPress={() => { onClose(); onCancel(item.id); }}>
                            <Ionicons name="trash-outline" size={16} color={colors.danger} />
                            <Text style={[styles.actionBtnText, { color: colors.danger }]}>Cancelar</Text>
                        </TouchableOpacity>
                    )}

                    {/* PING — ARCHIVE UX AUDIT + IMPLEMENTATION: hallazgo
                        físico real -- este footer no ofrecía NINGUNA acción
                        para archivar, en ningún estado (activo, resuelto,
                        cancelado), pese a que archiveCommitment ya existía
                        completo en backend. Disponible para un commitment
                        canónico ya materializado en cualquier estado --
                        nunca para una proposal (nunca tuvo su propia fila
                        archived_at). Independiente de onCancel: nunca
                        cambia status, sólo archived_at. Nunca ofrecido si YA
                        está archivado -- ver Restaurar abajo. */}
                    {!isProposal && !isArchived && onArchive && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.glassRaised }]} onPress={() => { onClose(); onArchive(item.id); }}>
                            <Ionicons name="archive-outline" size={16} color={colors.textSoft} />
                            <Text style={[styles.actionBtnText, { color: colors.textSoft }]}>Archivar</Text>
                        </TouchableOpacity>
                    )}

                    {/* PING — ARCHIVE LIFECYCLE COMPLETION: "Restaurar" es la
                        ÚNICA mutación ofrecida mientras isArchived es true
                        (junto con Ver en chat, de sólo lectura, arriba).
                        Limpia archived_at exclusivamente -- nunca reabre,
                        completa ni cancela; el status canónico intacto
                        decide qué vuelve a estar disponible después. */}
                    {!isProposal && isArchived && onRestore && (
                        <TouchableOpacity style={[styles.actionBtn, { backgroundColor: colors.accent }]} onPress={() => { onClose(); onRestore(item.id); }}>
                            <Ionicons name="arrow-undo-outline" size={16} color={colors.onAccent} />
                            <Text style={[styles.actionBtnText, { color: colors.onAccent }]}>Restaurar</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        backgroundColor: colors.scrim,
    },
    sheet: {
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
        maxHeight: '80%',
        minHeight: 320,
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
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 20,
        paddingVertical: 10,
    },
    title: {
        fontSize: 17,
        fontFamily: fonts.bold,
        flex: 1,
        marginRight: 10,
    },
    scrollBody: {
        paddingHorizontal: 20,
        paddingVertical: 10,
        gap: 14,
    },
    metaBlock: {
        borderRadius: 10,
        borderWidth: 1,
        padding: 14,
        gap: 8,
    },
    metaRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 12,
    },
    metaLabel: {
        fontSize: 12,
        fontFamily: fonts.semibold,
    },
    // A long name or date takes a second line instead of touching its label.
    metaValue: {
        flexShrink: 1,
        textAlign: 'right',
        fontSize: 13,
        fontFamily: fonts.semibold,
    },
    sectionBlock: {
        gap: 6,
    },
    sectionTitle: {
        fontSize: 12,
        fontFamily: fonts.bold,
        textTransform: 'uppercase',
        letterSpacing: 0.5,
    },
    bodyText: { fontFamily: fonts.regular,
        fontSize: 14,
        lineHeight: 20,
    },
    footer: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingTop: 12,
        borderTopWidth: StyleSheet.hairlineWidth,
        gap: 8,
        flexWrap: 'wrap',
    },
    // The buttons share the full width, so a second line never hangs alone.
    actionBtn: {
        flexGrow: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: radius.md,
        gap: 6,
    },
    actionBtnText: {
        fontSize: 13,
        fontFamily: fonts.bold,
    },
});
