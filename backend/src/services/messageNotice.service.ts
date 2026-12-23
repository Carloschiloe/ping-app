import { supabaseAdmin } from '../lib/supabaseAdmin';
import { withoutPeopleInFocus } from './focusMode.service';
import { groupOf } from './groupName.service';
import { NotificationService } from './notification.service';

/**
 * The phone notice of a new message, the same whether the person typed it or
 * Vorian sent it for them. Best effort: a failed notice never fails the message.
 */
export async function notifyNewMessage(senderId: string, conversationId: string, text: string): Promise<void> {
    try {
        const { data: recipients } = await supabaseAdmin
            .from('conversation_participants')
            .select('user_id, profiles!inner(expo_push_token)')
            .eq('conversation_id', conversationId)
            .neq('user_id', senderId);

        const reachable = await withoutPeopleInFocus((recipients || []).map((r: any) => r.user_id));
        const pushTokens = (recipients || [])
            .filter((r: any) => reachable.has(r.user_id))
            .map((r: any) => r.profiles?.expo_push_token)
            .filter((token: string | null | undefined) => !!token);
        if (pushTokens.length === 0) return;

        const { data: senderProfile } = await supabaseAdmin
            .from('profiles')
            .select('full_name, email')
            .eq('id', senderId)
            .single();

        const senderName = senderProfile?.full_name || senderProfile?.email?.split('@')[0] || 'Vorian User';
        let pushBody = text;
        if (text.startsWith('[audio]')) pushBody = '🎤 Mensaje de voz';
        else if (text.startsWith('[imagen]')) pushBody = '📷 Imagen';
        else if (text.startsWith('[document=')) pushBody = '📁 Documento';

        const group = await groupOf(conversationId);
        await NotificationService.sendPushNotifications({
            to: pushTokens,
            title: group ? group.name : senderName,
            body: group ? `${senderName}: ${pushBody}` : pushBody,
            data: { conversationId },
            sound: 'default',
        });
    } catch (pushErr) {
        console.error('[Push Notification Error]', pushErr);
    }
}
