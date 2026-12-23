import { supabaseAdmin } from '../lib/supabaseAdmin';
import { AppError } from '../utils/AppError';
import { assertConversationParticipant } from '../utils/authz';
import { tombstoneConversation } from './conversationApplication.service';
import { insertSystemMessage } from './message.service';

type Member = { user_id: string; role: string; joined_at?: string | null; profiles?: any };

const nameOf = (member?: Member) => {
    const profile = Array.isArray(member?.profiles) ? member?.profiles[0] : member?.profiles;
    return profile?.full_name?.trim() || 'Alguien';
};

async function setRole(conversationId: string, userId: string, role: 'admin' | 'member') {
    const { error } = await supabaseAdmin.from('conversation_participants')
        .update({ role }).eq('conversation_id', conversationId).eq('user_id', userId);
    if (error) throw new AppError('Unable to update the group', 500);
}

/**
 * Somebody leaves the group, or an admin takes them out. What they wrote and
 * what they agreed to stays; from here on they neither see nor receive the chat.
 * The group never ends up without an admin, and the last one to leave closes it.
 */
export async function removeFromGroup(actorUserId: string, conversationId: string, userId: string): Promise<{ closed: boolean }> {
    const leaving = actorUserId === userId;
    const actor = await assertConversationParticipant(actorUserId, conversationId);

    const { data: conversation, error: conversationError } = await supabaseAdmin
        .from('conversations').select('conversation_type').eq('id', conversationId).single();
    if (conversationError || !conversation) throw new AppError('Conversation not found', 404);
    if (conversation.conversation_type !== 'group') throw new AppError('This conversation is not a group', 400);
    if (!leaving && actor.role !== 'admin') throw new AppError('Only conversation admins can perform this action', 403);

    const { data, error } = await supabaseAdmin
        .from('conversation_participants')
        .select('user_id, role, joined_at, profiles(full_name)')
        .eq('conversation_id', conversationId)
        .order('joined_at', { ascending: true });
    if (error) throw new AppError('Unable to read the group', 500);
    const members = (data || []) as Member[];
    const member = members.find((m) => m.user_id === userId);
    if (!member) throw new AppError('Participant not found', 404);

    const staying = members.filter((m) => m.user_id !== userId);
    if (staying.length === 0) {
        // Only an admin may close it.
        if (member.role !== 'admin') await setRole(conversationId, userId, 'admin');
        await tombstoneConversation(conversationId, userId);
        return { closed: true };
    }

    // Before the last admin goes: whoever has been there the longest takes over.
    const heir = staying.some((m) => m.role === 'admin') ? undefined : staying[0];
    if (heir) await setRole(conversationId, heir.user_id, 'admin');

    const { error: removeError } = await supabaseAdmin.from('conversation_participants')
        .delete().eq('conversation_id', conversationId).eq('user_id', userId);
    if (removeError) throw new AppError('Unable to remove the participant', 500);

    const what = leaving
        ? `${nameOf(member)} salió del grupo`
        : `${nameOf(members.find((m) => m.user_id === actorUserId))} sacó a ${nameOf(member)}`;
    await insertSystemMessage(
        conversationId,
        heir ? `${what}. Ahora administra ${nameOf(heir)}` : what,
        actorUserId,
        { groupNotice: true },
        'group_members_changed',
    );
    return { closed: false };
}
