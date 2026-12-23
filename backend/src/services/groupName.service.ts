import { supabaseAdmin } from '../lib/supabaseAdmin';
import { toLegacyIsGroup } from '../utils/conversationCompat';

/** The group this chat is; null for a chat between two people. Never fails: only a label depends on it. */
export async function groupOf(conversationId: string): Promise<{ name: string } | null> {
    try {
        const { data, error } = await supabaseAdmin
            .from('conversations').select('conversation_type, name').eq('id', conversationId).maybeSingle();
        if (error) throw error;
        return data && toLegacyIsGroup(data.conversation_type) ? { name: data.name || 'Grupo' } : null;
    } catch (err: any) {
        console.warn('[Group] Could not read the conversation type', { code: err?.code });
        return null;
    }
}
