import { useState } from 'react';
import { Alert } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useDeleteMessage } from '../api/queries';
import { useAuth } from '../context/AuthContext';
import type { SharedContentItem } from '../types/sharedContent';
import { createClientMessageId } from '../utils/synchronization';
import { confirmAction } from '../design/ConfirmDialog';

/** Deleting and forwarding a file from the shared content of a chat, the same in both of its screens. */
export function useSharedItemActions(conversationId: string, onDeleted: () => void) {
    const [forwardItem, setForwardItem] = useState<SharedContentItem | null>(null);
    const [isForwarding, setIsForwarding] = useState(false);
    const { user } = useAuth();
    const queryClient = useQueryClient();
    const { mutateAsync: deleteMessage } = useDeleteMessage(conversationId);

    const canDelete = (item: SharedContentItem) => Boolean(user?.id && item.sender.id === user.id);

    const confirmDelete = async (item: SharedContentItem) => {
        if (!canDelete(item)) return;
        const ok = await confirmAction({
            title: 'Eliminar archivo',
            message: 'Se eliminará también del chat para todos. Esta acción no se puede deshacer.',
        });
        if (!ok) return;
        void deleteMessage(item.messageId).then(() => {
            onDeleted();
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }).catch(() => Alert.alert('No se pudo eliminar', 'Inténtalo nuevamente.'));
    };

    const forwardToConversation = async (targetConversationId: string) => {
        if (!forwardItem || isForwarding) return;
        setIsForwarding(true);
        try {
            await apiClient.post(`/conversations/${conversationId}/messages/${forwardItem.messageId}/forward`, {
                targetConversationId,
                clientMessageId: createClientMessageId(),
            });
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
            queryClient.invalidateQueries({ queryKey: ['conversation-messages', targetConversationId] });
            setForwardItem(null);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Reenviado', 'Archivo reenviado.');
        } catch {
            Alert.alert('No se pudo reenviar', 'Comprueba tu conexión e inténtalo nuevamente.');
        } finally {
            setIsForwarding(false);
        }
    };

    return { canDelete, confirmDelete, forwardItem, setForwardItem, isForwarding, forwardToConversation };
}
