import { supabaseAdmin } from '../lib/supabaseAdmin';
import { describeLocal } from './assistant/assistantTime';
import { resolveTimeZone } from './date-parser.service';
import { withoutPeopleInFocus } from './focusMode.service';
import { groupOf } from './groupName.service';
import { NotificationService } from './notification.service';

// The phone notices of an agreement: someone proposes it, answers it, moves
// its date or calls it off, and the others find out. Always best effort: what
// the person did is already saved, so a failed notice never turns it into an error.

type NoticeText = { title: string; body: string };
type NoticeData = { type: string; commitmentId: string; conversationId?: string | null };

type Agreement = {
    id: string;
    title: string;
    type?: string | null;
    due_at?: string | null;
    conversation_id?: string | null;
};

export type AgreedCommitment = Agreement & {
    owner_user_id?: string | null;
    assigned_to_user_id?: string | null;
    proposal_id?: string | null;
};

type Proposal = Agreement & {
    proposed_by_user_id: string;
    proposed_responsible_user_id?: string | null;
};

type ProposalAnswer = { participant_user_id: string; status: string };

/**
 * `text` receives who did it and how to write a date for the person who reads it.
 * `chatId` is where it was agreed: when that is a group, the notice names it.
 */
export async function notifyPeople(
    actorUserId: string,
    userIds: Array<string | null | undefined>,
    text: (actorName: string, when: (iso?: string | null) => string | null, userId: string) => NoticeText,
    data: NoticeData,
    chatId?: string | null,
): Promise<void> {
    try {
        const others = [...new Set(userIds.filter((id): id is string => !!id && id !== actorUserId))];
        if (others.length === 0) return;
        const reachable = await withoutPeopleInFocus(others);
        if (reachable.size === 0) return;

        const { data: profiles, error } = await supabaseAdmin
            .from('profiles')
            .select('id, full_name, timezone, expo_push_token')
            .in('id', [...reachable, actorUserId]);
        if (error) throw error;

        const actorName = profiles?.find((p: any) => p.id === actorUserId)?.full_name?.trim() || 'Alguien';
        const group = chatId ? await groupOf(chatId) : null;
        const messages = (profiles || [])
            .filter((p: any) => reachable.has(p.id) && p.expo_push_token)
            .map((p: any) => {
                const when = (iso?: string | null) =>
                    iso && !Number.isNaN(Date.parse(iso)) ? describeLocal(iso, resolveTimeZone(p.timezone)) : null;
                const { title, body } = text(actorName, when, p.id);
                return {
                    to: p.expo_push_token, title, body: group ? `${body}\nGrupo: ${group.name}` : body,
                    data, sound: 'default' as const,
                };
            });
        if (messages.length > 0) await NotificationService.sendPushNotifications(messages);
    } catch (err) {
        console.error('[Agreement notice] Not sent', { type: data.type, message: err instanceof Error ? err.message : 'unknown' });
    }
}

/** Everybody in a commitment: whose it is, who does it, and who agreed to it. */
export async function peopleIn(commitment: AgreedCommitment): Promise<string[]> {
    const people = [commitment.owner_user_id, commitment.assigned_to_user_id].filter((id): id is string => !!id);
    if (!commitment.proposal_id) return people;
    try {
        const { data, error } = await supabaseAdmin
            .from('commitment_proposal_responses')
            .select('participant_user_id')
            .eq('proposal_id', commitment.proposal_id);
        if (error) throw error;
        return [...new Set([...people, ...(data || []).map((row: any) => row.participant_user_id)])];
    } catch {
        console.warn('[Agreement notice] Could not read who agreed');
        return people;
    }
}

/** Something changed in a commitment that already exists. */
export async function notifyCommitment(
    actorUserId: string,
    commitment: AgreedCommitment,
    text: Parameters<typeof notifyPeople>[2],
    data: { type: string; conversationId?: string | null },
): Promise<void> {
    await notifyPeople(actorUserId, await peopleIn(commitment), text, { ...data, commitmentId: commitment.id }, commitment.conversation_id);
}

// The notices below carry no chat: touching them opens Pendientes, where the
// answer buttons are. `commitmentId` is what makes the installed app open it.

export async function notifyProposed(actorUserId: string, proposal: Proposal): Promise<void> {
    try {
        const { data, error } = await supabaseAdmin
            .from('commitment_proposal_responses')
            .select('participant_user_id')
            .eq('proposal_id', proposal.id);
        if (error) throw error;
        await notifyPeople(
            actorUserId,
            (data || []).map((row: any) => row.participant_user_id),
            (name, when, userId) => {
                const date = when(proposal.due_at);
                const forYou = proposal.type !== 'meeting' && proposal.proposed_responsible_user_id === userId;
                return {
                    title: proposal.type === 'meeting' ? `${name} te propone una reunión`
                        : forYou ? `${name} te pide algo` : `${name} te propone un acuerdo`,
                    body: `"${proposal.title}"${date ? `, ${date}` : ''}. Ábrelo para responder.`,
                };
            },
            { type: 'commitment_proposed', commitmentId: proposal.id },
            proposal.conversation_id,
        );
    } catch {
        console.warn('[Agreement notice] Could not read who has to answer');
    }
}

export async function notifyAnswered(
    actorUserId: string,
    decision: 'approve' | 'reject' | 'counter_propose',
    result: { proposal?: Proposal | null; commitment?: AgreedCommitment | null; responses?: ProposalAnswer[] | null },
    reason?: string | null,
): Promise<void> {
    const { proposal, commitment } = result;
    if (!proposal) return;
    const answers = result.responses || [];
    const everyone = [proposal.proposed_by_user_id, ...answers.map((a) => a.participant_user_id)];

    if (decision === 'counter_propose') {
        return notifyPeople(actorUserId, everyone, (name, when) => {
            const date = when(proposal.due_at);
            return {
                title: `${name} propone otra fecha`,
                body: `"${proposal.title}"${date ? `: ${date}` : ''}. Ábrelo para responder.`,
            };
        }, { type: 'commitment_counter_proposed', commitmentId: proposal.id }, proposal.conversation_id);
    }
    if (decision === 'reject') {
        const why = reason?.trim();
        return notifyPeople(actorUserId, everyone, (name) => ({
            title: `${name} no aceptó`,
            body: `"${proposal.title}"${why ? `: ${why}` : ''}`,
        }), { type: 'commitment_rejected', commitmentId: proposal.id }, proposal.conversation_id);
    }
    if (commitment) {
        return notifyPeople(actorUserId, everyone, (name, when) => {
            const date = when(commitment.due_at);
            return {
                title: `${name} aceptó`,
                body: `Quedó acordado: "${commitment.title}"${date ? `, ${date}` : ''}.`,
            };
        }, { type: 'commitment_accepted', commitmentId: commitment.id }, proposal.conversation_id);
    }
    // Answers still missing: only whoever is waiting for them wants each one.
    const missing = answers.filter((a) => a.status === 'pending').length;
    const waiting = [proposal.proposed_by_user_id, ...answers.filter((a) => a.status === 'counter_proposed').map((a) => a.participant_user_id)];
    return notifyPeople(actorUserId, waiting, (name) => ({
        title: `${name} aceptó`,
        body: `"${proposal.title}".${missing > 0 ? ` ${missing === 1 ? 'Falta 1 respuesta' : `Faltan ${missing} respuestas`}.` : ''}`,
    }), { type: 'commitment_accepted', commitmentId: proposal.id }, proposal.conversation_id);
}

/** Whoever proposed it takes it back before everybody answered. */
export async function notifyWithdrawn(actorUserId: string, proposal: Proposal): Promise<void> {
    const people = await peopleIn({ id: proposal.id, title: proposal.title, proposal_id: proposal.id });
    await notifyPeople(actorUserId, people, (name) => ({
        title: `${name} retiró su propuesta`,
        body: `"${proposal.title}". Ya no hay que responder.`,
    }), { type: 'commitment_withdrawn', commitmentId: proposal.id }, proposal.conversation_id);
}

/** Written down directly for someone else, without asking first. */
export async function notifyAssigned(actorUserId: string, commitment: AgreedCommitment): Promise<void> {
    await notifyPeople(actorUserId, [commitment.assigned_to_user_id], (name, when) => {
        const date = when(commitment.due_at);
        return { title: `${name} te encargó algo`, body: `"${commitment.title}"${date ? `, ${date}` : ''}.` };
    }, { type: 'commitment_assigned', commitmentId: commitment.id }, commitment.conversation_id);
}
