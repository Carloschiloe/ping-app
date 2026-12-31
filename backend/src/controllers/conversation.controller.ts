import { createHash } from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { processUserMessage } from '../services/message.service';
import { withoutPeopleInFocus } from '../services/focusMode.service';
import { NotificationService } from '../services/notification.service';
import { groupOf } from '../services/groupName.service';
import { notifyNewMessage } from '../services/messageNotice.service';
import { AppError } from '../utils/AppError';
import { assertCanReferenceProfiles, assertConversationParticipant } from '../utils/authz';
import {
    getOrCreateDirectConversationId,
    getOrCreateSelfConversationId,
} from '../services/conversation.service';
import {
    createConversationInvitation,
    verifyConversationInvitation,
} from '../utils/conversationInvitation';
import { createInviteLinkToken, verifyInviteLinkToken } from '../utils/inviteLink';
import { toLegacyMessageListShape } from '../utils/messageCompat';
import { toLegacyIsGroup, toLegacyIsSelf, toLegacyArchived } from '../utils/conversationCompat';
import { verifyContactProofForRequester } from '../utils/contactDiscovery';
import {
    forwardMessage as forwardMessageApplication,
    markConversationRead,
    markConversationUnread,
    markWaitingAsDelivered,
} from '../services/messagingApplication.service';
import { getLegacyConversationMedia, getSharedContent } from '../services/sharedContent.service';
import { TtlCache } from '../utils/ttlCache';
import { assertDirectChatNotBlocked } from '../services/accountSafety.service';

const conversationListCache = new TtlCache<{ conversations: any[] }>(3_000, 512);
const conversationListCacheEnabled = process.env.NODE_ENV !== 'test';

/** Their next list of chats is read again, not the one kept for a few seconds. */
export const forgetConversationList = (userId: string) => conversationListCache.delete(userId);

/** «Última vez en línea» turned off in Ajustes: nobody else receives it. If it cannot be known, it is not sent. */
async function hidePrivateLastSeen(participants: any[], userId: string): Promise<void> {
    const ids = [...new Set(participants.map((p) => p.user_id as string).filter((id) => id !== userId))];
    if (ids.length === 0) return;
    const { data, error } = await supabaseAdmin.from('profiles').select('id, privacy_last_seen').in('id', ids);
    const visible = new Set((error ? [] : data || []).filter((p: any) => p.privacy_last_seen !== false).map((p: any) => p.id));
    for (const p of participants) {
        if (p.user_id !== userId && p.profiles && !visible.has(p.user_id)) p.profiles = { ...p.profiles, last_seen: null };
    }
}

// POST /conversations — create or find existing 1-on-1 conversation
export const createOrFind = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const { otherUserId } = req.body;

        if (!otherUserId) {
            res.status(400).json({ error: 'otherUserId is required' });
            return;
        }
        if (otherUserId === userId) {
            const conversationId = await getOrCreateSelfConversationId(userId);
            conversationListCache.delete(userId);
            res.json({ conversationId });
            return;
        }

        await assertCanReferenceProfiles(userId, [otherUserId]);

        const conversationId = await getOrCreateDirectConversationId(userId, otherUserId);
        conversationListCache.delete(userId);
        res.status(201).json({ conversationId });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to create conversation' : error.message });
    }
};

// POST /conversations/self — get or create self-chat (Mis Recordatorios)
export const createSelf = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const conversationId = await getOrCreateSelfConversationId(userId);
        conversationListCache.delete(userId);
        res.json({ conversationId });
    } catch (error: any) {
        res.status(500).json({ error: 'Unable to create conversation' });
    }
};


// GET /conversations — list all conversations for the current user
export const latest = async (req: Request, res: Response): Promise<void> => {
    try {
        const { data, error } = await supabaseAdmin
            .from('conversation_participants')
            .select('conversation_id, conversations(last_message_id)')
            .eq('user_id', req.user!.id);
        if (error) throw error;
        const marks = (data || []).map((row: any) => {
            const conversation = Array.isArray(row.conversations) ? row.conversations[0] : row.conversations;
            return `${row.conversation_id}:${conversation?.last_message_id ?? ''}`;
        }).sort();
        res.json({ latest: createHash('sha256').update(marks.join('|')).digest('hex') });
    } catch {
        res.status(500).json({ error: 'Unable to check conversations' });
    }
};

export const list = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;

        // The list never waits for this, nor fails because of it.
        void Promise.resolve().then(() => markWaitingAsDelivered(userId))
            .catch((error) => console.warn('[receipts] delivery not marked:', error?.message));

        const cached = conversationListCacheEnabled ? conversationListCache.get(userId) : undefined;
        if (cached) {
            res.json(cached);
            return;
        }

        // Get all conversation IDs and archived status for this user.
        // V2: archived_at (timestamptz) reemplaza archived (boolean); se
        // deriva el alias booleano "archived" para el mobile actual.
        const { data: participations, error: pErr } = await supabaseAdmin
            .from('conversation_participants')
            .select('conversation_id, archived_at, marked_unread_at, last_read_at')
            .eq('user_id', userId);

        if (pErr) throw pErr;

        const conversationIds = participations?.map(p => p.conversation_id) || [];
        const archivedMap: Record<string, boolean> = {};
        const manuallyUnreadMap: Record<string, boolean> = {};
        const lastReadMap: Record<string, number> = {};
        participations?.forEach(p => {
            archivedMap[p.conversation_id] = toLegacyArchived(p.archived_at);
            manuallyUnreadMap[p.conversation_id] = !!p.marked_unread_at;
            if (p.last_read_at) lastReadMap[p.conversation_id] = Date.parse(p.last_read_at);
        });

        if (conversationIds.length === 0) {
            const response = { conversations: [] };
            if (conversationListCacheEnabled) conversationListCache.set(userId, response);
            res.json(response);
            return;
        }

        // Fetch conversation metadata.
        // V2: conversation_type reemplaza is_group; admin_id ya no existe
        // (se deriva de conversation_participants.role mas abajo); mode,
        // pinned_message_id y active_commitment_id pertenecen al modulo
        // Operacion (postergado) y todavia no existen en el esquema V2 —
        // se devuelven con defaults seguros de compatibilidad.
        //
        // The three do not need each other: asked together, the list takes the
        // time of the slowest one instead of the sum.
        const [
            { data: conversationsData, error: cErr },
            { data: participantRows, error: apErr },
            { data: unreadCountsData, error: unreadErr },
        ] = await Promise.all([
            supabaseAdmin
                .from('conversations')
                .select('id, conversation_type, name, avatar_url, deleted_at, last_message_id, last_message_at, last_message_text')
                .in('id', conversationIds)
                .is('deleted_at', null),
            // All participants in these conversations (incluye al propio
            // usuario para poder derivar quien es admin del grupo).
            supabaseAdmin
                .from('conversation_participants')
                .select('conversation_id, user_id, role, profiles(id, email, full_name, avatar_url, last_seen)')
                .in('conversation_id', conversationIds),
            // Unread es una propiedad del receipt del actor, no del status global.
            supabaseAdmin
                .from('message_receipts')
                .select('message_id, messages!inner(conversation_id, metadata, deleted_at, created_at)')
                .eq('user_id', userId)
                .is('read_at', null)
                .in('messages.conversation_id', conversationIds),
        ]);

        if (cErr) throw cErr;
        const activeConversationIds = (conversationsData || []).map((conversation) => conversation.id);
        if (activeConversationIds.length === 0) {
            const response = { conversations: [] };
            if (conversationListCacheEnabled) conversationListCache.set(userId, response);
            res.json(response);
            return;
        }

        if (apErr) throw apErr;
        if (unreadErr) throw unreadErr;
        const active = new Set(activeConversationIds);
        const allParticipants = (participantRows || []).filter((p) => active.has(p.conversation_id));

        // The canonical conversation snapshot identifies the last message.
        // Fetching by those IDs avoids downloading the entire history of every
        // conversation just to keep the first row of each group.
        const lastMessageIds = (conversationsData || [])
            .map((conversation) => conversation.last_message_id)
            .filter((id): id is string => typeof id === 'string' && id.length > 0);
        const [{ data: cachedLastMessages, error: cachedLastMessagesError }] = await Promise.all([
            lastMessageIds.length > 0
                ? supabaseAdmin
                    .from('messages')
                    .select('id, conversation_id, content, created_at, metadata, status, sender_id, deleted_at, message_receipts(*)')
                    .in('id', lastMessageIds)
                : { data: [], error: null },
            hidePrivateLastSeen(allParticipants, userId),
        ]);

        if (cachedLastMessagesError) throw cachedLastMessagesError;

        // The preview shows the last message a person wrote. When the snapshot
        // points at a system notice (or is missing on older rows), look up the
        // latest human message of just that conversation.
        const isHumanMessage = (message: any) => !message.metadata?.isSystem;
        const humanSnapshots = (cachedLastMessages || []).filter(isHumanMessage);
        const loadedLastMessageIds = new Set(humanSnapshots.map((message) => message.id));
        const conversationsWithoutSnapshot = (conversationsData || [])
            .filter((conversation) => {
                const snapshotId = conversation.last_message_id;
                return typeof snapshotId !== 'string'
                    || snapshotId.length === 0
                    || !loadedLastMessageIds.has(snapshotId);
            })
            .map((conversation) => conversation.id);

        const fallbackLastMessages = await Promise.all(conversationsWithoutSnapshot.map(async (conversationId) => {
            const { data, error } = await supabaseAdmin
                .from('messages')
                .select('id, conversation_id, content, created_at, metadata, status, sender_id, deleted_at, message_receipts(*)')
                .eq('conversation_id', conversationId)
                .is('system_event_type', null)
                .order('created_at', { ascending: false })
                .limit(20);
            if (error) throw error;
            return (data || []).find(isHumanMessage) || null;
        }));
        const lastMessages = [...humanSnapshots, ...fallbackLastMessages.filter((message): message is NonNullable<typeof message> => message !== null)];

        const unreadCounts = (unreadCountsData || []).reduce((acc: Record<string, number>, receipt: any) => {
            const message = Array.isArray(receipt.messages) ? receipt.messages[0] : receipt.messages;
            // Someone who turned off read receipts has no «read» on the receipt
            // itself: what they already opened is known by last_read_at.
            const opened = message && Date.parse(message.created_at) <= (lastReadMap[message.conversation_id] ?? 0);
            if (message && !opened && !message.metadata?.isSystem && !message.deleted_at) {
                acc[message.conversation_id] = (acc[message.conversation_id] || 0) + 1;
            }
            return acc;
        }, {});

        // Build response
        const lastMsgMap: Record<string, any> = {};
        lastMessages?.forEach(m => {
            if (!lastMsgMap[m.conversation_id]) {
                lastMsgMap[m.conversation_id] = toLegacyMessageListShape([m], userId)[0];
            }
        });

        const participantMap: Record<string, any[]> = {};
        const otherParticipantMap: Record<string, any[]> = {};
        const adminIdMap: Record<string, string | null> = {};
        allParticipants.forEach(p => {
            if (!participantMap[p.conversation_id]) participantMap[p.conversation_id] = [];
            participantMap[p.conversation_id].push(p.profiles);

            if (p.user_id !== userId) {
                if (!otherParticipantMap[p.conversation_id]) otherParticipantMap[p.conversation_id] = [];
                otherParticipantMap[p.conversation_id].push(p.profiles);
            }

            if (p.role === 'admin' && !adminIdMap[p.conversation_id]) {
                adminIdMap[p.conversation_id] = p.user_id;
            }
        });

        const convMap: Record<string, any> = {};
        conversationsData?.forEach(c => {
            convMap[c.id] = c;
        });

        const conversations = activeConversationIds.map(id => {
            const conv = convMap[id];
            const isGroup = toLegacyIsGroup(conv?.conversation_type);
            const isSelf = toLegacyIsSelf(
                conv?.conversation_type,
                participantMap[id]?.length || 0
            );
            let otherUser = null;
            let groupMetadata = null;

            if (isGroup) {
                groupMetadata = {
                    name: conv.name,
                    avatar_url: conv.avatar_url,
                    admin_id: adminIdMap[id] || null,
                    participants: otherParticipantMap[id] || []
                };
            } else {
                // For 1-on-1 chats, just grab the first other participant
                otherUser = otherParticipantMap[id]?.[0] || null;
            }

            return {
                id,
                isGroup,
                isSelf,
                // mode/pinnedMessageId/activeCommitmentId: modulo Operacion,
                // postergado — defaults seguros hasta esa fase de adaptacion.
                mode: 'chat',
                pinnedMessageId: null,
                activeCommitmentId: null,
                otherUser,
                groupMetadata,
                lastMessage: lastMsgMap[id] || null,
                unreadCount: unreadCounts[id] || 0,
                manuallyUnread: manuallyUnreadMap[id] || false,
                archived: archivedMap[id] || false,
            };
        }).sort((a, b) => {
            const timeA = a.lastMessage?.created_at || '';
            const timeB = b.lastMessage?.created_at || '';
            return timeB.localeCompare(timeA);
        });

        const response = { conversations };
        if (conversationListCacheEnabled) conversationListCache.set(userId, response);
        res.json(response);
    } catch (error: any) {
        res.status(500).json({ error: 'Unable to load conversations' });
    }
};

// PATCH /conversations/:id/archive - Toggle archive status
export const toggleArchive = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const conversationId = req.params.id as string;

        // Get current status.
        // V2: archived_at (timestamptz) reemplaza archived (boolean).
        const { data: part, error: getErr } = await supabaseAdmin
            .from('conversation_participants')
            .select('archived_at')
            .eq('conversation_id', conversationId)
            .eq('user_id', userId)
            .single();

        if (getErr || !part) {
            res.status(404).json({ error: 'Participation not found' });
            return;
        }

        const newStatus = !toLegacyArchived(part.archived_at);

        const { error: updateErr } = await supabaseAdmin
            .from('conversation_participants')
            .update({ archived_at: newStatus ? new Date().toISOString() : null })
            .eq('conversation_id', conversationId)
            .eq('user_id', userId);

        if (updateErr) throw updateErr;

        conversationListCache.delete(userId);
        res.json({ success: true, archived: newStatus });
    } catch (error: any) {
        res.status(500).json({ error: 'Unable to update conversation' });
    }
};

// GET /conversations/:id/messages
export const getMessages = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const conversationId = req.params.id as string;
        const scrollToMessageId = req.query.scrollToMessageId as string | undefined;
        const before = req.query.before as string | undefined;
        const requestedLimit = Number.parseInt(req.query.limit as string, 10);
        const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(requestedLimit, 1), 100) : 50;

        await assertConversationParticipant(userId, conversationId);

        const selectQuery = '*, attachments!attachments_message_id_fkey(id, kind, mime_type, size_bytes, duration_ms, original_filename, lifecycle_status, created_at), profiles!sender_id(id, email, full_name, avatar_url), message_reactions(*, profiles:user_id(id, email, full_name, avatar_url)), reply_to:reply_to_id(id, content, deleted_at, profiles!sender_id(email, full_name, avatar_url)), message_receipts(*)';
        let finalMessages: any[] = [];
        let hasMore = false;
        let targetFound: boolean | undefined;

        // With `before` it is the next page of that window, not the window again.
        if (scrollToMessageId && !before) {
            // Find the target message date
            const { data: targetMsg } = await supabaseAdmin
                .from('messages')
                .select('created_at')
                .eq('id', scrollToMessageId)
                .eq('conversation_id', conversationId)
                .is('deleted_at', null)
                .maybeSingle();

            if (targetMsg) {
                targetFound = true;
                // Fetch 30 older messages (including the target)
                const { data: older } = await supabaseAdmin
                    .from('messages')
                    .select(selectQuery)
                    .eq('conversation_id', conversationId)
                    .lte('created_at', targetMsg.created_at)
                    .order('created_at', { ascending: false })
                    .limit(30);

                // Fetch 30 newer messages
                const { data: newer } = await supabaseAdmin
                    .from('messages')
                    .select(selectQuery)
                    .eq('conversation_id', conversationId)
                    .gt('created_at', targetMsg.created_at)
                    .order('created_at', { ascending: true }) // ASC to get the ones right after
                    .limit(30);

                // Combine: newer reversed (so newest is first, matching order desc) + older
                finalMessages = [...(newer || []).reverse(), ...(older || [])];
                hasMore = true; // For scrollTo, we assume there might be more in both directions but simple pagination usually only goes back
            } else {
                targetFound = false;
                const { data: messages, error } = await supabaseAdmin
                    .from('messages')
                    .select(selectQuery)
                    .eq('conversation_id', conversationId)
                    .order('created_at', { ascending: false })
                    .limit(limit + 1);
                if (error) throw error;
                hasMore = Boolean(messages && messages.length > limit);
                finalMessages = hasMore ? (messages || []).slice(0, limit) : messages || [];
            }
        } else if (before) {
            // Fetch messages older than the 'before' timestamp
            const { data: messages, error } = await supabaseAdmin
                .from('messages')
                .select(selectQuery)
                .eq('conversation_id', conversationId)
                .lt('created_at', before)
                .order('created_at', { ascending: false })
                .limit(limit + 1);

            if (error) throw error;

            if (messages && messages.length > limit) {
                hasMore = true;
                finalMessages = messages.slice(0, limit);
            } else {
                finalMessages = messages || [];
            }
        } else {
            // Default load (last N messages)
            const { data: messages, error } = await supabaseAdmin
                .from('messages')
                .select(selectQuery)
                .eq('conversation_id', conversationId)
                .order('created_at', { ascending: false })
                .limit(limit + 1);

            if (error) throw error;

            if (messages && messages.length > limit) {
                hasMore = true;
                finalMessages = messages.slice(0, limit);
            } else {
                finalMessages = messages || [];
            }
        }

        res.json({ messages: toLegacyMessageListShape(finalMessages, userId), hasMore, ...(targetFound !== undefined ? { targetFound } : {}) });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to load messages' : error.message });
    }
};

// POST /conversations/:id/messages
export const sendMessage = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const { id: conversationId } = req.params;
        const { text, reply_to_id, mentioned_user_id, client_message_id, meta, attachment, attachmentId } = req.body;
        console.info(`[API] SendMessage conversation=${conversationId} hasReply=${!!reply_to_id} hasMention=${!!mentioned_user_id}`);

        if (!text) {
            res.status(400).json({ error: 'text is required' });
            return;
        }

        await assertDirectChatNotBlocked(userId, conversationId as string);

        const result = await processUserMessage(
            userId,
            text,
            conversationId as string,
            reply_to_id,
            mentioned_user_id,
            meta,
            client_message_id,
            attachment,
            attachmentId,
        );
        conversationListCache.delete(userId);

        await notifyNewMessage(userId, conversationId as string, text);

        res.status(201).json(result);
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to send message' : error.message });
    }
};

// POST /conversations/:id/messages/:messageId/forward
export const forwardMessage = async (req: Request, res: Response): Promise<void> => {
    try {
        const actorUserId = req.user!.id;
        const sourceConversationId = String(req.params.id || '');
        const sourceMessageId = String(req.params.messageId || '');
        const destinationConversationId = String(
            req.body?.targetConversationId
            || req.body?.target_conversation_id
            || req.body?.destinationConversationId
            || req.body?.destination_conversation_id
            || '',
        );
        const clientMessageId = req.body?.clientMessageId ?? req.body?.client_message_id;
        const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        if (
            !uuidPattern.test(sourceConversationId)
            || !uuidPattern.test(sourceMessageId)
            || !uuidPattern.test(destinationConversationId)
        ) {
            res.status(400).json({ error: 'Valid source, message, and destination identifiers are required' });
            return;
        }
        if (clientMessageId !== undefined && clientMessageId !== null && !uuidPattern.test(String(clientMessageId))) {
            res.status(400).json({ error: 'clientMessageId must be a valid UUID' });
            return;
        }

        await assertDirectChatNotBlocked(actorUserId, destinationConversationId);

        const result = await forwardMessageApplication({
            actorUserId,
            sourceConversationId,
            sourceMessageId,
            destinationConversationId,
            clientMessageId: clientMessageId ? String(clientMessageId) : undefined,
        });
        conversationListCache.delete(actorUserId);
        // Told like any other message; a repeated request is not told twice.
        if (!result.idempotentReplay) {
            await notifyNewMessage(actorUserId, destinationConversationId, result.message?.content || 'Mensaje reenviado');
        }
        res.status(result.idempotentReplay ? 200 : 201).json(result);
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({ error: statusCode === 500 ? 'Unable to forward message' : error.message });
    }
};

// POST /conversations/from-contact — starts a direct conversation only from a
// short-lived proof issued after matching an explicitly authorized device contact.
export const createFromContact = async (req: Request, res: Response): Promise<void> => {
    try {
        const requesterUserId = req.user!.id;
        const match = verifyContactProofForRequester(req.body.proof, requesterUserId);
        if (match.matchedUserId === requesterUserId) {
            res.status(400).json({ error: 'No puedes iniciar un chat contigo mediante contactos' });
            return;
        }

        const conversationId = await getOrCreateDirectConversationId(
            requesterUserId,
            match.matchedUserId
        );
        conversationListCache.delete(requesterUserId);
        res.json({ conversationId });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'No se pudo iniciar la conversación' : error.message,
        });
    }
};

export const createInvitation = async (req: Request, res: Response): Promise<void> => {
    try {
        const inviterUserId = req.user!.id;
        const inviteeEmail = String(req.body.inviteeEmail).trim().toLowerCase();
        const { data: invitee, error } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .eq('email', inviteeEmail)
            .limit(1)
            .maybeSingle();

        if (error) throw error;
        if (!invitee || invitee.id === inviterUserId) {
            res.status(400).json({
                error: invitee?.id === inviterUserId
                    ? 'No puedes invitarte a ti mismo'
                    : 'No existe una cuenta Vorian con ese correo',
            });
            return;
        }

        res.json(createConversationInvitation(inviterUserId, invitee.id));
    } catch {
        res.status(500).json({ error: 'No se pudo crear la invitación' });
    }
};

export const acceptInvitation = async (req: Request, res: Response): Promise<void> => {
    try {
        const acceptingUserId = req.user!.id;
        const invitation = verifyConversationInvitation(req.body.token);
        if (invitation.inviteeUserId !== acceptingUserId) {
            res.status(403).json({ error: 'Esta invitación fue creada para otra cuenta' });
            return;
        }
        if (invitation.inviterUserId === acceptingUserId) {
            res.status(400).json({ error: 'No puedes aceptar tu propia invitación' });
            return;
        }

        const conversationId = await getOrCreateDirectConversationId(
            invitation.inviterUserId,
            acceptingUserId
        );
        conversationListCache.delete(acceptingUserId);
        res.json({ conversationId });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'No se pudo aceptar la invitación' : error.message,
        });
    }
};

// POST /invite-links — the signed-in person's own link to share with a contact.
export const createInviteLink = async (req: Request, res: Response): Promise<void> => {
    try {
        const token = createInviteLinkToken(req.user!.id);
        res.json({ token, url: `https://vorian.app/invite/${token}` });
    } catch {
        res.status(500).json({ error: 'No se pudo crear la invitación' });
    }
};

// POST /invite-links/accept — whoever opens someone's link is connected with them.
export const acceptInviteLink = async (req: Request, res: Response): Promise<void> => {
    try {
        const acceptingUserId = req.user!.id;
        const { inviterUserId } = verifyInviteLinkToken(req.body.token);
        if (inviterUserId === acceptingUserId) {
            res.status(400).json({ error: 'Esta es tu propia invitación. Envíala a otra persona.' });
            return;
        }
        const { data: inviter, error } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, avatar_url')
            .eq('id', inviterUserId)
            .maybeSingle();
        if (error) throw error;
        if (!inviter) {
            res.status(404).json({ error: 'La cuenta que te invitó ya no existe' });
            return;
        }

        const conversationId = await getOrCreateDirectConversationId(inviterUserId, acceptingUserId);
        conversationListCache.delete(acceptingUserId);
        conversationListCache.delete(inviterUserId);
        res.json({ conversationId, otherUser: inviter });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'No se pudo aceptar la invitación' : error.message,
        });
    }
};

// PATCH /conversations/:id/read
export const markAsRead = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const { id: conversationId } = req.params;

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('privacy_read_receipts')
            .eq('id', userId)
            .single();
        if (profile?.privacy_read_receipts === false) {
            // Read receipts are disabled for this user: message_receipts stays
            // untouched (real read history is never faked), but the manual
            // "unread" marker is a private UI preference, not a receipt —
            // opening/reading the conversation still resolves it.
            await supabaseAdmin
                .from('conversation_participants')
                .update({ marked_unread_at: null, last_read_at: new Date().toISOString() })
                .eq('conversation_id', conversationId)
                .eq('user_id', userId);
            conversationListCache.delete(userId);
            res.json({ success: true, status: 'skipped', updated: 0 });
            return;
        }

        const updated = await markConversationRead(userId, conversationId as string);
        conversationListCache.delete(userId);
        res.json({ success: true, updated });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'Unable to mark conversation as read' : error.message,
        });
    }
};

// PATCH /conversations/:id/unread
export const markAsUnread = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const { id: conversationId } = req.params;

        const updated = await markConversationUnread(userId, conversationId as string);
        conversationListCache.delete(userId);
        res.json({ success: true, updated });
    } catch (error: any) {
        const statusCode = error instanceof AppError ? error.statusCode : 500;
        res.status(statusCode).json({
            error: statusCode === 500 ? 'Unable to mark conversation as unread' : error.message,
        });
    }
};

export const pingConversation = async (req: Request, res: Response): Promise<void> => {
    try {
        const userId = req.user!.id;
        const conversationId = req.params.id as string;

        await assertConversationParticipant(userId, conversationId);
        await assertDirectChatNotBlocked(userId, conversationId);

        // 1. Get recipients (all participants except sender)
        const { data: recipients } = await supabaseAdmin
            .from('conversation_participants')
            .select('user_id, profiles!inner(full_name, expo_push_token)')
            .eq('conversation_id', conversationId)
            .neq('user_id', userId);

        if (!recipients || recipients.length === 0) {
            res.status(404).json({ error: 'No recipients found' });
            return;
        }

        // 2. Get sender name
        const { data: sender } = await supabaseAdmin
            .from('profiles')
            .select('full_name')
            .eq('id', userId)
            .single();

        const senderName = sender?.full_name || 'Alguien';

        // 3. Send notifications
        const reachable = await withoutPeopleInFocus(recipients.map((r: any) => r.user_id));
        const tokens = recipients
            .filter((r: any) => reachable.has(r.user_id))
            .map((r: any) => r.profiles?.expo_push_token)
            .filter((t: string | null) => !!t);

        if (tokens.length > 0) {
            const group = await groupOf(conversationId);
            await NotificationService.sendPushNotifications({
                to: tokens,
                title: '🚨 ¿Sigues ahí?',
                body: group ? `${senderName} te está esperando en ${group.name}.` : `${senderName} te está esperando.`,
                data: { conversationId },
                sound: 'default'
            });
        }

        res.json({ success: true });
    } catch (error: any) {
        res.status(500).json({ error: 'Unable to notify conversation' });
    }
};

export const getConversationMedia = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const userId = req.user!.id;
        const conversationId = req.params.id as string;
        const mediaMessages = await getLegacyConversationMedia(userId, conversationId);
        res.status(200).json({ messages: toLegacyMessageListShape(mediaMessages) });
    } catch (error) {
        next(error);
    }
};

export const getConversationSharedContent = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const category = typeof req.query.category === 'string' ? req.query.category : 'summary';
        const rawLimit = Number(req.query.limit || 30);
        const result = await getSharedContent(req.user!.id, req.params.id as string, {
            category: category as any,
            kind: req.query.kind as any,
            cursor: req.query.cursor as string | undefined,
            limit: Number.isFinite(rawLimit) ? Math.max(1, Math.min(100, Math.trunc(rawLimit))) : 30,
        });
        res.status(200).json(result);
    } catch (error) {
        next(error);
    }
};
