import { apiClient, ApiError } from '../api/client';
import { uploadPrivateMessageAttachment } from '../lib/privateFiles';
import type { PendingMessage } from '../hooks/useOfflineSync';
import { classifySendFailure, type SyncResult } from './synchronization';

/** Sends one waiting message. Repeating it is safe: the server knows it by its client id. */
export async function sendPendingMessage(msg: PendingMessage): Promise<SyncResult> {
    try {
        if (!msg.userId) return { state: 'rejected', error: 'El mensaje no pertenece a la cuenta activa.' };
        if (msg.attachment?.uploadState === 'unavailable') {
            return {
                state: 'rejected',
                error: msg.lastError || 'El adjunto no quedó disponible para reintentar el envío.',
            };
        }

        let attachment = msg.attachment;
        if (attachment?.localUri) {
            attachment = await uploadPrivateMessageAttachment(
                msg.conversationId || '',
                attachment.localUri,
                attachment.mimeType,
                attachment.fileName,
                attachment.durationMs,
                msg.clientMessageId,
                msg.userId,
            );
        }

        const sent: any = await apiClient.post(`/conversations/${msg.conversationId}/messages`, {
            text: msg.text,
            meta: msg.meta,
            reply_to_id: msg.replyToId,
            mentioned_user_id: msg.mentionedUserId,
            client_message_id: msg.clientMessageId,
            attachmentId: attachment?.attachmentId,
            attachment: attachment?.attachmentId ? undefined : attachment,
        }, {}, { expectedUserId: msg.userId });
        return { state: 'confirmed', message: sent?.message };
    } catch (error) {
        return classifySendFailure(
            error instanceof ApiError ? error.status : null,
            error instanceof Error ? error.message : 'No se pudo confirmar el resultado del envío',
        );
    }
}
