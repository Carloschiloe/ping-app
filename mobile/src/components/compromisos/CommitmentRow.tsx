import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActionSheetIOS, Platform, Modal, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, isToday, isTomorrow } from 'date-fns';
import { es } from 'date-fns/locale';
import { useNavigation } from '@react-navigation/native';
import { normalizeCommitmentStatus } from '../../utils/commitmentStatus';
import { resolveConversationId, canViewOriginConversation, isCommitmentOverdue } from '../../utils/commitmentDisplay';
import { getCommitmentPrimaryAction } from '../../utils/commitmentPrimaryAction';
import { getProposalParticipationState } from '../../utils/agreement';
import { getActorPresentation } from '../../utils/actorPresentation';
import { dayBadge } from './dayBadge';
import type { ChatsTabNavigationProp } from '../../navigation/types';
import { colors, radius } from '../../design/tokens';
import { fonts } from '../../design/typography';
import { SheetFill, sheetSurface, useSheetBottom } from '../../design/Sheet';

interface CommitmentRowProps {
    commitment: any;
    currentUserId?: string;
    contactNameMap?: Record<string, string>;
    onMarkDone: (id: string) => void;
    // M-1H fix — recibe el objeto completo, no sólo el id: el caller necesita
    // `commitment._isAgreementProposal` para despachar al endpoint correcto
    // (proposal vs commitment canónico son entidades distintas con IDs de
    // tablas distintas — ver docs del hallazgo real, caso "Entrenar").
    onConfirm: (commitment: any) => void;
    onOpenReschedule: (commitment: any) => void;
    onOpenDetail: (commitment: any) => void;
    onCancel?: (id: string) => void;
    // M-1H v6 (Gap A del final proposal lifecycle gate): rechazar una
    // commitment_proposal pendiente -- sólo ofrecido cuando el actor mismo
    // puede responder (nunca "rechazar por Alejandra").
    onReject?: (commitment: any) => void;
    // PROPOSAL UX (hallazgo real "Entrenar" — el "Cancelar" del ActionSheet
    // nativo es sólo el botón de descartar el menú, index 0, nunca una
    // acción de negocio; retirar una proposal propia pending es una acción
    // DISTINTA de onCancel, que sólo aplica a un commitment canónico ya
    // materializado). Sólo ofrecido al proposer (isProposer), nunca al
    // responder -- "retirar por Alejandra" sería el mismo error que
    // "rechazar por Alejandra" ya prohibido para onReject.
    onWithdraw?: (commitment: any) => void;
    // PING — ARCHIVE UX AUDIT + IMPLEMENTATION: archiveCommitment ya existía
    // completo en backend (archived_at, status intacto -- ver
    // commitment.service.ts) pero ninguna UI lo ofrecía (hallazgo físico:
    // el menú de un commitment resuelto/cancelado sólo tenía Ver
    // detalle/Ver conversación/Cerrar, sin forma de archivar). "Archivar"
    // NUNCA reemplaza "Cancelar {tarea/reunión}" (transición de dominio
    // real, status -> cancelled) -- son dos acciones independientes que
    // pueden coexistir en un commitment activo.
    onArchive?: (id: string) => void;
    // PING — ARCHIVE LIFECYCLE COMPLETION: contraparte simétrica de
    // onArchive, ofrecida SOLO cuando el commitment ya está archivado
    // (isArchived, derivado de c.archived_at). Restaurar limpia
    // archived_at únicamente -- nunca reabre, completa ni cancela; el
    // status canónico ya existente decide qué acciones vuelven a estar
    // disponibles una vez restaurado.
    onRestore?: (id: string) => void;
    // "Me deben": a commitment I handed to someone else gets "Recordarle"
    // (a drafted note the user decides to send) and "Ya me lo dio" (close
    // it) instead of the actions meant for the person who owes it.
    onNudge?: (commitment: any) => void;
    onReceived?: (id: string) => void;
    // "Terminados y cancelados": a cancelled commitment can be brought back.
    onReopen?: (id: string) => void;
}

export function formatWhen(iso?: string | null): string {
    if (!iso) return 'Sin fecha';
    const date = new Date(iso);
    const time = format(date, 'HH:mm', { locale: es });

    if (isToday(date)) return `Hoy · ${time}`;
    if (isTomorrow(date)) return `Mañana · ${time}`;

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (diffMs > 0) {
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        if (diffDays === 0) return `hoy · ${time}`;
        if (diffDays === 1) return `ayer · ${time}`;
        return `hace ${diffDays}d · ${time}`;
    }

    return `${format(date, 'd MMM', { locale: es })} · ${time}`;
}

export function CommitmentRow({
    commitment: c,
    currentUserId,
    contactNameMap = {},
    onMarkDone,
    onConfirm,
    onOpenReschedule,
    onOpenDetail,
    onCancel: onCancelProp,
    onReject,
    onWithdraw,
    onArchive,
    onRestore,
    onNudge,
    onReceived,
    onReopen,
}: CommitmentRowProps) {
    const navigation = useNavigation<ChatsTabNavigationProp>();
    const [menuVisible, setMenuVisible] = useState(false);
    const menuBottom = useSheetBottom(24);

    const status = normalizeCommitmentStatus(c.status);
    const isMeeting = c.type === 'meeting';
    const hasConversation = canViewOriginConversation(c);
    const conversationId = resolveConversationId(c);
    // M-1H v5: isCommitmentOverdue ya excluye toda commitment_proposal
    // (regla principal) -- antes esta fila tenía su PROPIA cuarta fórmula de
    // "vencido" (dateFnsIsPast + status abierto, sin el carve-out de mismo
    // día ni la exclusión de proposals), que sí marcaba "Entrenar" en rojo.
    const isOverdueItem = isCommitmentOverdue(c);
    const isFinished = ['resolved', 'cancelled', 'rejected'].includes(status);
    // PING — ARCHIVE LIFECYCLE COMPLETION: archive is a VISIBILITY state,
    // orthogonal to lifecycle status (isFinished above) -- archived_at can
    // be set on an active, resolved, OR cancelled commitment. While
    // archived, every mutation action (Reprogramar, Completar, Cancelar,
    // Proponer otra fecha, Rechazar/Retirar propuesta) must be hidden; the
    // only actions offered are Ver detalle/Ver conversación/Restaurar.
    // Restoring first (clearing archived_at) is what makes those actions
    // reappear, gated by the commitment's UNCHANGED canonical status --
    // never a shortcut that skips the restore step.
    const isArchived = !!c.archived_at;
    const primaryAction = getCommitmentPrimaryAction(c, currentUserId);
    const isProposal = c._isAgreementProposal === true;
    // M-1H v6 (Gap A, secciones 2/6): "Proponer otra fecha"/"Rechazar
    // propuesta" sólo se ofrecen cuando el actor mismo puede responder --
    // nunca para el caso Carlos (primaryAction==='waiting'), donde "rechazar
    // por Alejandra" sería exactamente el error que este ticket prohíbe.
    // PROPOSAL UX FIX 1 (hallazgo físico real: el proposer de una proposal
    // SOLO veía "Rechazar propuesta"/"Proponer otra fecha" pese a que
    // respond_to_commitment_proposal exige una fila real en
    // commitment_proposal_responses -- una proposal solo nunca la tiene, así
    // que ambas acciones siempre devolvían 403). primaryAction==='accept' por
    // sí solo NO alcanza (también es 'accept' para el caso solo, donde el
    // camino real es /confirm, no /respond) -- se exige además
    // actorHasRecordedResponse, la señal canónica existente
    // (getProposalParticipationState, agreement.ts) que expone exactamente
    // si existe esa fila, nunca inferida por título/status en esta pantalla.
    const proposalParticipation = isProposal ? getProposalParticipationState(c, currentUserId) : null;
    const canRespondToProposal = isProposal && primaryAction === 'accept' && !!proposalParticipation?.actorHasRecordedResponse;
    // PROPOSAL UX — el proposer es owner_user_id en el shape que ya consume
    // esta fila (toAgreementView, backend, mapea proposed_by_user_id ->
    // owner_user_id para el cliente): mismo campo que ya usa isOwner en
    // GroupTaskCard.tsx, nunca un campo nuevo/paralelo.
    const isProposer = isProposal && c.owner_user_id === currentUserId;
    // Only the creator or the person it was given to may cancel it (the server
    // answers 403 to anyone else), so the option is shown to them alone.
    const onCancel = currentUserId && (c.owner_user_id === currentUserId || c.assigned_to_user_id === currentUserId) ? onCancelProp : undefined;
    // ROOT-CAUSE FIX (hallazgo físico real, "Entrenar" no mostraba "Retirar
    // propuesta"): mobile NUNCA recibe el status crudo de
    // commitment_proposals ('pending') -- toAgreementView
    // (commitmentProposal.service.ts) lo remapea intencionalmente a 'proposed'
    // antes de serializar, exactamente el mismo `status` ya normalizado en la
    // línea de arriba (const status = normalizeCommitmentStatus(c.status)),
    // reutilizado aquí en vez de comparar contra c.status crudo por segunda
    // vez con un valor que el wire contract nunca produce.
    const canWithdrawProposal = isProposer && status === 'proposed';

    // COMMITMENT UX + ACTOR-AWARE SUGGESTIONS (sección 19) — presentación
    // canónica única, nunca un roleLabel()/waiting-label reimplementado por
    // pantalla. `contactNameMap` fallback preservado tal cual (mismo lookup
    // que ya existía) para no regresionar el caso de un commitment delegado
    // a un contacto externo sin perfil real.
    const presentation = getActorPresentation(
        {
            ...c,
            assignee: c.assignee || (contactNameMap[c.assigned_to_user_id] ? { full_name: contactNameMap[c.assigned_to_user_id] } : null),
        },
        currentUserId,
    );

    const goToChat = () => {
        if (!conversationId) return;
        navigation.navigate('Chats', {
            screen: 'Chat',
            params: {
                conversationId,
                isGroup: true,
                otherUser: null,
                groupMetadata: { id: conversationId, name: null, avatar_url: null },
                mode: 'chat',
                scrollToMessageId: c.message_id || undefined,
                commitmentId: c.id,
                commitmentTitle: c.title,
            },
        });
    };

    // ─── Primary Action Button ─────────────────────────────────────────────
    // M-1H v5 — getCommitmentPrimaryAction reemplaza el chequeo directo de
    // `status==='proposed'` (regla principal del ticket): para una
    // commitment_proposal donde el actor ya aprobó y sólo falta otra
    // persona (caso real "Entrenar"), NUNCA se ofrece "Confirmar" -- se
    // muestra en cambio "Esperando a <persona>", sin acción disponible.
    const renderPrimaryAction = () => {
        // PING — ARCHIVE LIFECYCLE COMPLETION: an archived commitment must
        // never offer its primary mutation button either -- not only the
        // overflow menu. An active (non-finished) commitment CAN be
        // archived, so isFinished alone is not enough here.
        if (onReopen && status === 'cancelled' && !isArchived) {
            return (
                <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                    onPress={() => onReopen(c.id)}
                >
                    <Ionicons name="arrow-undo-outline" size={13} color={colors.accentBright} />
                    <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>Reactivar</Text>
                </TouchableOpacity>
            );
        }
        if (isFinished || isArchived) return null;

        const isOwedToMe = !isProposal && c.owner_user_id === currentUserId
            && !!c.assigned_to_user_id && c.assigned_to_user_id !== currentUserId;
        const answersNewDate = status === 'counter_proposal' && primaryAction === 'accept';
        if (onNudge && isOwedToMe && !answersNewDate) {
            return (
                <>
                    <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                        onPress={() => onNudge(c)}
                    >
                        <Ionicons name="notifications-outline" size={13} color={colors.accentBright} />
                        <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>Recordarle</Text>
                    </TouchableOpacity>
                    {onReceived && primaryAction === 'complete' && (
                        <TouchableOpacity
                            style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                            onPress={() => onReceived(c.id)}
                        >
                            <Ionicons name="checkmark" size={13} color={colors.accentBright} />
                            <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>Ya me lo dio</Text>
                        </TouchableOpacity>
                    )}
                </>
            );
        }

        // Sección 9/11/12: "waiting" ya no renderiza su propio badge aquí --
        // el statusLabel actor-aware/lifecycle-aware se muestra como línea
        // propia en la jerarquía principal (ver statusLine más abajo), nunca
        // compitiendo por ancho con el título ni con el resto de acciones.
        if (primaryAction === 'waiting' || primaryAction === 'none') return null;

        const doneButton = (
            <TouchableOpacity
                style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                onPress={() => onMarkDone(c.id)}
            >
                <Ionicons name="checkmark" size={13} color={colors.accentBright} />
                <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>{isMeeting ? 'Se hizo' : 'Listo'}</Text>
            </TouchableOpacity>
        );

        // Something without a date can still be done: a small calendar
        // button sits next to "Listo" instead of replacing it.
        if (!c.due_at && primaryAction === 'complete') {
            return (
                <>
                    <TouchableOpacity
                        style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                        onPress={() => onOpenReschedule(c)}
                        accessibilityLabel="Poner fecha"
                    >
                        <Ionicons name="calendar-outline" size={13} color={colors.accentBright} />
                    </TouchableOpacity>
                    {doneButton}
                </>
            );
        }
        if (!c.due_at && !(answersNewDate && !isProposal)) {
            return (
                <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                    onPress={() => onOpenReschedule(c)}
                >
                    <Ionicons name="calendar-outline" size={13} color={colors.accentBright} />
                    <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>Poner fecha</Text>
                </TouchableOpacity>
            );
        }
        if (primaryAction === 'accept') {
            return (
                <TouchableOpacity
                    style={[styles.primaryBtn, { backgroundColor: colors.accentTint }]}
                    onPress={() => onConfirm(c)}
                >
                    <Text style={[styles.primaryBtnText, { color: colors.accentBright }]}>
                        {c._isAgreementProposal ? 'Aceptar' : 'Confirmar'}
                    </Text>
                </TouchableOpacity>
            );
        }
        if (primaryAction === 'complete') return doneButton;
        return null;
    };

    // ─── Menu ─────────────────────────────────────────────────────────────
    // M-1H v6 (Gap A, secciones 2/3/4/5 del ticket): "Reprogramar fecha"/
    // "Cancelar {tarea/reunión}" son transiciones de un commitment YA activo
    // -- nunca se ofrecen para una commitment_proposal (llamarían al
    // endpoint equivocado con un proposal_id). "Proponer otra fecha"/
    // "Rechazar propuesta" reutilizan el flujo REAL ya existente
    // (respond_to_commitment_proposal, decision counter_propose/reject) y
    // sólo aparecen cuando el actor mismo puede responder -- nunca para
    // Carlos (caso "Entrenar", esperando a Alejandra).
    // PROPOSAL UX — "Retirar propuesta" es la contraparte del proposer para
    // el mismo caso "Entrenar": Carlos SÍ puede retirar su propia proposal
    // pending (reject_commitment_proposal_with_evidence exige exactamente
    // proposed_by_user_id=actor), aun cuando no puede "responder" a su
    // propia proposal.
    // PING — ACTIONSHEET DISMISS SEMANTICS FIX (physical UX fail): el
    // índice 0 del ActionSheet nativo es sólo el dismiss del menú
    // (cancelButtonIndex) -- SIEMPRE presente, incluso cuando el estado
    // terminal (resolved/cancelled) oculta toda acción de dominio real
    // (ver TERMINAL LIFECYCLE ACTIONS FIX arriba). Antes se llamaba
    // literalmente "Cancelar", el MISMO texto que la acción de dominio real
    // `Cancelar ${tarea/reunión}` (unas líneas más abajo) -- en un
    // commitment ya resuelto/cancelado esa acción de dominio no aparece en
    // absoluto, así que el ÚNICO "Cancelar" visible en el menú era este
    // dismiss, leído naturalmente por el usuario como "cancelar el
    // compromiso" (certificación física real: "Salida a los Muermos"
    // resuelto y "entrenar" cancelado, ambos mostrando sólo "Cancelar" +
    // "Ver detalle"/"Ver conversación"). "Cerrar" nunca puede confundirse
    // con una mutación de dominio -- el dismiss y la acción real de cancelar
    // ahora son visual y semánticamente distinguibles en todo estado.
    const openMenu = () => {
        if (Platform.OS === 'ios') {
            const options = [
                'Cerrar',
                'Ver detalle',
                // PING — TERMINAL LIFECYCLE ACTIONS FIX: "Reprogramar fecha"
                // (counter_propose) is only a valid transition from
                // proposed/accepted/counter_proposal (COMMITMENT_TRANSITION_TABLE,
                // commitmentTransitions.ts) -- a terminal commitment
                // (resolved/cancelled/rejected) can never be silently
                // rescheduled; backend already rejects this with 409, but
                // this menu offered it anyway for ANY non-proposal item
                // regardless of status. Same !isFinished guard "Cancelar"
                // already uses two lines below -- never a new concept.
                // PING — ARCHIVE LIFECYCLE COMPLETION: !isArchived added to
                // every mutation guard in this array -- an archived
                // commitment must show ONLY Ver detalle/Ver conversación/
                // Restaurar, never Reprogramar/Completar/Cancelar/proposal
                // actions, regardless of its underlying canonical status.
                !isProposal && !isFinished && !isArchived ? 'Reprogramar fecha' : null,
                canRespondToProposal && !isArchived ? 'Proponer otra fecha' : null,
                hasConversation ? 'Ver conversación' : null,
                canRespondToProposal && !isArchived ? 'Rechazar propuesta' : null,
                onWithdraw && canWithdrawProposal && !isArchived ? 'Retirar propuesta' : null,
                // FIX 2 (vocabulario "Cancelar tarea/reunión"): esta es la
                // ÚNICA fila que invoca la mutación de dominio real
                // (onCancel -> POST /commitments/:id/cancel). El dismiss del
                // índice 0 ahora dice "Cerrar" (ver ACTIONSHEET DISMISS
                // SEMANTICS FIX arriba) -- las dos filas ya no pueden
                // confundirse entre sí en ningún estado, incluido un
                // commitment activo donde AMBAS podrían coexistir.
                onCancel && !isFinished && !isProposal && !isArchived ? `Cancelar ${isMeeting ? 'reunión' : 'tarea'}` : null,
                // PING — ARCHIVE UX AUDIT + IMPLEMENTATION: "Archivar" sólo
                // llena archived_at (soft-delete/visibilidad, ver
                // commitment.service.ts archiveCommitment) -- nunca cambia
                // status, nunca reemplaza "Cancelar {tarea/reunión}" (esa es
                // la única fila que hace status -> cancelled). Disponible en
                // cualquier estado de un commitment canónico ya materializado
                // (activo, resuelto, cancelado) -- nunca para una
                // commitment_proposal (nunca tuvo su propia fila
                // archived_at; retirarla usa onWithdraw, un concepto
                // distinto). Nunca ofrecido si YA está archivado (isArchived
                // -- ver Restaurar abajo, la única acción simétrica válida
                // en ese estado).
                onArchive && !isProposal && !isArchived ? 'Archivar' : null,
                // PING — ARCHIVE LIFECYCLE COMPLETION: "Restaurar" es la
                // ÚNICA mutación ofrecida mientras isArchived es true (junto
                // con las acciones de sólo-lectura Ver detalle/Ver
                // conversación arriba). Limpia archived_at exclusivamente --
                // nunca reabre, completa ni cancela.
                onRestore && isArchived ? 'Restaurar' : null,
            ].filter(Boolean) as string[];
            const destructiveButtonIndex = canRespondToProposal
                ? options.indexOf('Rechazar propuesta')
                : (onWithdraw && canWithdrawProposal ? options.indexOf('Retirar propuesta') : undefined);

            ActionSheetIOS.showActionSheetWithOptions(
                { options, cancelButtonIndex: 0, destructiveButtonIndex, title: c.title },
                (idx) => {
                    if (idx === 0) return;
                    const opt = options[idx];
                    if (opt === 'Ver detalle') onOpenDetail(c);
                    else if (opt === 'Reprogramar fecha' || opt === 'Proponer otra fecha') onOpenReschedule(c);
                    else if (opt === 'Ver conversación') goToChat();
                    else if (opt === 'Rechazar propuesta' && onReject) onReject(c);
                    else if (opt === 'Retirar propuesta' && onWithdraw) onWithdraw(c);
                    else if (opt === 'Archivar' && onArchive) onArchive(c.id);
                    else if (opt === 'Restaurar' && onRestore) onRestore(c.id);
                    else if (opt.startsWith('Cancelar ') && onCancel) onCancel(c.id);
                }
            );
        } else {
            setMenuVisible(true);
        }
    };

    const badge = dayBadge(c.due_at);
    // "Tuyo" says nothing new in "Yo debo": only another person is worth a line.
    const relation = presentation.relationLabel === 'Tuyo' ? null : presentation.relationLabel;
    const metaParts = [isMeeting ? 'Reunión' : null, relation].filter(Boolean) as string[];
    const statusColor = status === 'resolved'
        ? colors.success
        : status === 'cancelled' || status === 'rejected'
            ? colors.danger
            : colors.textSoft;

    return (
        <TouchableOpacity
            style={styles.row}
            onPress={() => onOpenDetail(c)}
            activeOpacity={0.7}
        >
            <View
                style={[
                    styles.dayBadge,
                    { backgroundColor: isOverdueItem ? `${colors.danger}26` : colors.glassRaised },
                ]}
            >
                <Text style={[styles.dayBadgeDay, { color: isOverdueItem ? colors.danger : colors.text }]} numberOfLines={1}>
                    {badge.day}
                </Text>
                {!!badge.detail && (
                    <Text style={[styles.dayBadgeDetail, { color: isOverdueItem ? colors.danger : colors.textSoft }]} numberOfLines={1}>
                        {badge.detail}
                    </Text>
                )}
            </View>

            <View style={[styles.content, isFinished && { opacity: 0.75 }]}>
                <View style={styles.titleRow}>
                    <Text
                        style={[
                            styles.title,
                            { color: colors.text },
                            status === 'resolved' && styles.strikethrough,
                            status === 'cancelled' && { color: colors.textFaint },
                        ]}
                        numberOfLines={2}
                    >
                        {c.title}
                    </Text>
                    <TouchableOpacity
                        onPress={openMenu}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        style={styles.moreBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Más opciones de ${c.title}`}
                    >
                        <Ionicons name="ellipsis-horizontal" size={18} color={colors.textFaint} />
                    </TouchableOpacity>
                </View>

                {metaParts.length > 0 && (
                    <View style={styles.metaRow}>
                        {isMeeting && <Ionicons name="people-outline" size={13} color={colors.textSoft} />}
                        <Text style={[styles.metaLine, styles.metaText, { color: colors.textSoft }]} numberOfLines={1}>
                            {metaParts.join(' · ')}
                        </Text>
                    </View>
                )}

                {!!presentation.statusLabel && (
                    <Text style={[styles.statusLine, { color: statusColor }]} numberOfLines={2}>
                        {presentation.statusLabel}{presentation.proposalDatePassed ? ' · Fecha propuesta ya pasó' : ''}
                    </Text>
                )}

                <View style={styles.actionsRow}>
                    {renderPrimaryAction()}
                    {hasConversation && (
                        <TouchableOpacity onPress={goToChat} style={styles.chatLink} hitSlop={10} accessibilityRole="button">
                            <Ionicons name="chatbubble-ellipses-outline" size={11} color={colors.accentBright} />
                            <Text style={[styles.chatLinkText, { color: colors.accentBright }]}>Conversación</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            {/* Sección 17 del ticket: reemplaza el View absolutamente
                posicionado (podía superponerse a la fila) por el mismo
                Modal real ya probado en GroupTaskCard.tsx/TodayItemRow.tsx
                -- se pinta siempre por encima de todo. */}
            <Modal visible={Platform.OS !== 'ios' && menuVisible} transparent animationType="fade" onRequestClose={() => setMenuVisible(false)}>
                <Pressable style={styles.modalOverlay} onPress={() => setMenuVisible(false)}>
                    <View style={[styles.actionMenu, { paddingBottom: menuBottom }]}>
                        <SheetFill />
                        <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onOpenDetail(c); }}>
                            <Ionicons name="information-circle-outline" size={18} color={colors.text} />
                            <Text style={[styles.androidMenuText, { color: colors.text }]}>Ver detalle</Text>
                        </TouchableOpacity>
                        {/* PING — TERMINAL LIFECYCLE ACTIONS FIX: same !isFinished
                            guard as the iOS branch above and as "Cancelar" below --
                            a terminal commitment can never be silently rescheduled.
                            PING — ARCHIVE LIFECYCLE COMPLETION: !isArchived added
                            to every mutation guard below, same criterion as iOS. */}
                        {!isProposal && !isFinished && !isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onOpenReschedule(c); }}>
                                <Ionicons name="calendar-outline" size={18} color={colors.text} />
                                <Text style={[styles.androidMenuText, { color: colors.text }]}>Reprogramar fecha</Text>
                            </TouchableOpacity>
                        )}
                        {canRespondToProposal && !isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onOpenReschedule(c); }}>
                                <Ionicons name="calendar-outline" size={18} color={colors.text} />
                                <Text style={[styles.androidMenuText, { color: colors.text }]}>Proponer otra fecha</Text>
                            </TouchableOpacity>
                        )}
                        {hasConversation && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); goToChat(); }}>
                                <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.text} />
                                <Text style={[styles.androidMenuText, { color: colors.text }]}>Ver conversación</Text>
                            </TouchableOpacity>
                        )}
                        {canRespondToProposal && onReject && !isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onReject(c); }}>
                                <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                                <Text style={[styles.androidMenuText, { color: colors.danger }]}>Rechazar propuesta</Text>
                            </TouchableOpacity>
                        )}
                        {onWithdraw && canWithdrawProposal && !isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onWithdraw(c); }}>
                                <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                                <Text style={[styles.androidMenuText, { color: colors.danger }]}>Retirar propuesta</Text>
                            </TouchableOpacity>
                        )}
                        {onCancel && !isFinished && !isProposal && !isArchived && (
                            // FIX 2 (vocabulario "Cancelar tarea/reunión"):
                            // acción de dominio real (onCancel -> POST
                            // /commitments/:id/cancel). El dismiss del Modal
                            // Android (línea de abajo) ahora dice "Cerrar",
                            // nunca ambiguo con esta fila.
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onCancel(c.id); }}>
                                <Ionicons name="trash-outline" size={18} color={colors.danger} />
                                <Text style={[styles.androidMenuText, { color: colors.danger }]}>{`Cancelar ${isMeeting ? 'reunión' : 'tarea'}`}</Text>
                            </TouchableOpacity>
                        )}
                        {/* PING — ARCHIVE UX AUDIT + IMPLEMENTATION: mismo
                            criterio que la rama iOS -- disponible para un
                            commitment canónico en cualquier estado (activo,
                            resuelto, cancelado), nunca para una proposal,
                            nunca cambia status (sólo archived_at). Nunca
                            ofrecido si YA está archivado -- ver Restaurar. */}
                        {onArchive && !isProposal && !isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onArchive(c.id); }}>
                                <Ionicons name="archive-outline" size={18} color={colors.textSoft} />
                                <Text style={[styles.androidMenuText, { color: colors.textSoft }]}>Archivar</Text>
                            </TouchableOpacity>
                        )}
                        {/* PING — ARCHIVE LIFECYCLE COMPLETION: "Restaurar"
                            es la ÚNICA mutación ofrecida mientras
                            isArchived es true. Limpia archived_at
                            exclusivamente -- nunca reabre/completa/cancela. */}
                        {onRestore && isArchived && (
                            <TouchableOpacity style={styles.androidMenuItem} onPress={() => { setMenuVisible(false); onRestore(c.id); }}>
                                <Ionicons name="arrow-undo-outline" size={18} color={colors.accentBright} />
                                <Text style={[styles.androidMenuText, { color: colors.accentBright }]}>Restaurar</Text>
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity style={styles.androidMenuItem} onPress={() => setMenuVisible(false)}>
                            <Ionicons name="close-outline" size={18} color={colors.textFaint} />
                            <Text style={[styles.androidMenuText, { color: colors.textFaint }]}>Cerrar</Text>
                        </TouchableOpacity>
                    </View>
                </Pressable>
            </Modal>
        </TouchableOpacity>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: 'row',
        // The content is a vertical stack (title, meta, status, actions);
        // aligning to the top keeps the day badge beside the title.
        alignItems: 'flex-start',
        paddingVertical: 12,
        paddingHorizontal: 12,
        gap: 12,
    },
    dayBadge: {
        width: 56,
        flexShrink: 0,
        borderRadius: 10,
        paddingVertical: 6,
        alignItems: 'center',
    },
    dayBadgeDay: {
        fontSize: 13,
        fontFamily: fonts.bold,
    },
    dayBadgeDetail: {
        fontSize: 12,
        fontFamily: fonts.medium,
        marginTop: 1,
    },
    content: {
        flex: 1,
        gap: 3,
    },
    titleRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: 6,
    },
    // Sección 9/14 del ticket: el título es la ÚNICA cosa en su línea salvo
    // el botón "..." (28x28, flexShrink:0) -- nunca comparte ancho con un
    // person-chip ni con un badge de estado, causa mecánica real del
    // wrap-a-mitad-de-palabra ("Levanta/rse") reportado en la certificación
    // física. `flexShrink: 1` explícito (además de flex:1) para que RN
    // nunca intente medir el texto a su ancho intrínseco completo antes de
    // encogerlo -- necesario en Android para envolver por palabra completa.
    title: {
        flex: 1,
        flexShrink: 1,
        fontSize: 15,
        fontFamily: fonts.semibold,
        lineHeight: 20,
    },
    strikethrough: {
        textDecorationLine: 'line-through',
    },
    // Sección 10/13: "Carlos propone · Hoy 18:00" -- relación + cuándo en
    // una sola línea secundaria, nunca un arrow-glyph ambiguo ("← Carlos").
    metaLine: {
        fontSize: 12,
        fontFamily: fonts.medium,
    },
    metaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    metaText: {
        flexShrink: 1,
    },
    // Sección 10/11: "Necesita tu respuesta" / "Esperando a Alejandra" --
    // línea propia, con el ancho COMPLETO de la fila disponible (nunca los
    // 150px que tenía el badge horizontal antiguo).
    statusLine: {
        fontSize: 12,
        fontFamily: fonts.semibold,
    },
    chatLink: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
    },
    chatLinkText: {
        fontSize: 11,
        fontFamily: fonts.medium,
    },
    // Sección 9: fila de acciones DEBAJO del título/metadata, nunca al
    // lado -- el botón primario ya no compite por ancho con el título.
    actionsRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginTop: 4,
    },
    primaryBtn: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 12,
        minHeight: 32,
        borderRadius: radius.sm,
        gap: 5,
        alignSelf: 'flex-start',
    },
    primaryBtnText: {
        fontSize: 13,
        fontFamily: fonts.bold,
    },
    moreBtn: {
        width: 28,
        height: 28,
        alignItems: 'center',
        justifyContent: 'center',
    },
    modalOverlay: {
        flex: 1,
        backgroundColor: colors.scrim,
        justifyContent: 'flex-end',
    },
    actionMenu: {
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        paddingVertical: 8,
        paddingBottom: 24,
        ...sheetSurface,
    },
    androidMenuItem: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 20,
        paddingVertical: 14,
        gap: 12,
    },
    androidMenuText: {
        fontSize: 15,
        fontFamily: fonts.medium,
    },
});
