import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActionSheetIOS, Platform, Modal, Pressable } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { format } from 'date-fns/format';
import { isToday } from 'date-fns/isToday';
import { isTomorrow } from 'date-fns/isTomorrow';
import { es } from 'date-fns/locale/es';
import { useNavigation } from '@react-navigation/native';
import { normalizeCommitmentStatus } from '../../utils/commitmentStatus';
import { resolveConversationId, canViewOriginConversation, isCommitmentOverdue } from '../../utils/commitmentDisplay';
import { getCommitmentPrimaryAction } from '../../utils/commitmentPrimaryAction';
import { getProposalParticipationState } from '../../utils/agreement';
import { getActorPresentation } from '../../utils/actorPresentation';
import { dueText, newDateText, otherPersonText } from '../../utils/commitmentWhen';
import type { ChatsTabNavigationProp } from '../../navigation/types';
import { colors, radius, themed } from '../../design/tokens';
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

    // ─── What the row lets you do ──────────────────────────────────────────
    // One gesture per row, always in the same place: the circle on the left
    // marks it done; a button on the right only when someone needs an answer.
    // Everything else lives in the detail, one tap on the row away.
    const canAct = !isFinished && !isArchived;
    const isOwedToMe = !isProposal && c.owner_user_id === currentUserId
        && !!c.assigned_to_user_id && c.assigned_to_user_id !== currentUserId;
    const canClose = canAct && primaryAction === 'complete';
    const doneLabel = isOwedToMe && onReceived ? 'Ya me lo dio' : isMeeting ? 'Se hizo' : 'Listo';

    const renderLead = () => {
        if (canClose) {
            return (
                <TouchableOpacity
                    onPress={() => (isOwedToMe && onReceived ? onReceived(c.id) : onMarkDone(c.id))}
                    style={styles.lead}
                    hitSlop={{ top: 8, bottom: 8, left: 12, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${doneLabel}: ${c.title}`}
                >
                    <View style={[styles.check, isOverdueItem && styles.checkLate]}>
                        {isMeeting && <Ionicons name="people" size={13} color={isOverdueItem ? colors.danger : colors.silver} />}
                    </View>
                </TouchableOpacity>
            );
        }
        const icon = status === 'resolved' ? 'checkmark-circle'
            : isFinished ? 'close-circle-outline'
                : isArchived ? 'archive-outline'
                    : primaryAction === 'accept' ? 'help-circle-outline' : 'hourglass-outline';
        const color = status === 'resolved' ? colors.success : canAct && primaryAction === 'accept' ? colors.silver : colors.textFaint;
        return <View style={styles.lead}><Ionicons name={icon} size={icon === 'hourglass-outline' ? 20 : 26} color={color} /></View>;
    };

    const renderAction = () => {
        if (onReopen && status === 'cancelled' && !isArchived) return pill('Reactivar', () => onReopen(c.id));
        if (!canAct) return null;
        if (primaryAction === 'accept') {
            return pill('Aceptar', () => onConfirm(c), true);
        }
        if (onNudge && isOwedToMe) return pill('Recordarle', () => onNudge(c));
        return null;
    };

    const pill = (label: string, onPress: () => void, strong = false) => (
        <TouchableOpacity
            style={[styles.pill, strong && styles.pillStrong]}
            onPress={onPress}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`${label}: ${c.title}`}
        >
            <Text style={[styles.pillText, strong && styles.pillTextStrong]}>{label}</Text>
        </TouchableOpacity>
    );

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

    // One line under the title: when, and with whom.
    const newDate = newDateText(c, currentUserId);
    const who = isProposal ? presentation.relationLabel : otherPersonText(c, currentUserId);
    const waitingFor = canAct && primaryAction === 'waiting' ? presentation.statusLabel : null;
    const closedAs = isFinished ? presentation.statusLabel : null;
    const when = closedAs ?? newDate ?? dueText(c.due_at, isOverdueItem);
    const rest = [
        isMeeting ? 'Reunión' : null,
        newDate ? null : who,
        waitingFor,
        presentation.proposalDatePassed && canAct ? 'La fecha ya pasó' : null,
    ].filter(Boolean).join(' · ');

    return (
        <TouchableOpacity
            style={styles.row}
            onPress={() => onOpenDetail(c)}
            onLongPress={openMenu}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={[c.title, when, rest].filter(Boolean).join(', ')}
            accessibilityHint="Abre el detalle. Mantén presionado para más opciones."
        >
            {renderLead()}
            <View style={[styles.content, isFinished && styles.contentClosed]}>
                <Text style={styles.title} numberOfLines={2}>{c.title}</Text>
                <Text style={styles.metaLine} numberOfLines={2}>
                    <Text style={isOverdueItem ? styles.metaLate : styles.metaWhen}>{when}</Text>
                    {rest ? ` · ${rest}` : ''}
                </Text>
            </View>
            {renderAction()}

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

const styles = themed(() => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 68,
        paddingVertical: 12,
        paddingLeft: 14,
        paddingRight: 16,
        gap: 12,
    },
    lead: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
    check: {
        width: 26, height: 26, borderRadius: 13, borderWidth: 1.6, borderColor: colors.textFaint,
        alignItems: 'center', justifyContent: 'center',
    },
    checkLate: { borderColor: colors.danger },
    content: { flex: 1, gap: 3 },
    contentClosed: { opacity: 0.75 },
    title: { fontSize: 16, fontFamily: fonts.semibold, lineHeight: 21, color: colors.text },
    metaLine: { fontSize: 13.5, lineHeight: 18, fontFamily: fonts.regular, color: colors.textSoft },
    metaWhen: { fontFamily: fonts.medium, color: colors.textSoft },
    metaLate: { fontFamily: fonts.semibold, color: colors.danger },
    pill: {
        minHeight: 36, paddingHorizontal: 14, borderRadius: radius.full,
        alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentTint,
    },
    pillStrong: { backgroundColor: colors.accent },
    pillText: { fontSize: 14, fontFamily: fonts.semibold, color: colors.accentBright },
    pillTextStrong: { color: colors.onAccent },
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
}));
