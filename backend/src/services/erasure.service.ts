import { supabaseAdmin } from '../lib/supabaseAdmin';
import { reportCutoff } from '../utils/privacy';

// Deleting has to erase. A deleted message used to be only hidden: its words,
// its photo or audio and what was heard in it stayed on the server. Here they
// go for good. Every step can run again without harm, and marks its work only
// when all of it is done, so one that fails is simply tried again.

const BATCH = 100;
const DAY_MS = 24 * 3600 * 1000;
const FILE_NAME = 'eliminado';
/** What is left of a private commitment that could not be removed from the history. */
export const ERASED_TITLE = 'Compromiso eliminado';

type StoredFile = { id: string; bucket: string; object_path: string };

function check(error: unknown): void {
    if (error) throw error;
}

async function removeFiles(files: StoredFile[]): Promise<void> {
    for (const bucket of new Set(files.map((file) => file.bucket))) {
        const { error } = await supabaseAdmin.storage.from(bucket)
            .remove(files.filter((file) => file.bucket === bucket).map((file) => file.object_path));
        check(error);
    }
}

/** The words, files and transcripts of messages someone deleted. A reported one waits until its report is gone. */
export async function eraseDeletedMessages(now = Date.now()): Promise<number> {
    const { data: reports, error: reportsError } = await supabaseAdmin
        .from('content_reports').select('message_id').not('message_id', 'is', null).gt('created_at', reportCutoff(now));
    check(reportsError);
    const reported = [...new Set((reports || []).map((row: any) => row.message_id as string))];

    let erased = 0;
    for (;;) {
        let due = supabaseAdmin.from('messages').select('id').not('deleted_at', 'is', null).is('metadata->>erased', null);
        if (reported.length) due = due.not('id', 'in', `(${reported.join(',')})`);
        const { data: messages, error } = await due.limit(BATCH);
        check(error);
        const ids = (messages || []).map((row: any) => row.id as string);
        if (ids.length === 0) return erased;

        const { data: files, error: filesError } = await supabaseAdmin
            .from('attachments').select('id, bucket, object_path').in('message_id', ids);
        check(filesError);
        if (files?.length) {
            await removeFiles(files as StoredFile[]);
            const fileIds = files.map((file: any) => file.id);
            check((await supabaseAdmin.from('audio_transcriptions').delete().in('attachment_id', fileIds)).error);
            check((await supabaseAdmin.from('attachments').update({ original_filename: FILE_NAME, metadata: {} }).in('id', fileIds)).error);
        }
        check((await supabaseAdmin.from('conversations').update({ last_message_text: null }).in('last_message_id', ids)).error);
        check((await supabaseAdmin.from('messages').update({
            content: '', text: '', meta: {}, media_url: null, media_bucket: null, media_object_path: null, media_metadata: {},
            metadata: { erased: true },
        }).in('id', ids)).error);
        erased += ids.length;
        if (ids.length < BATCH) return erased;
    }
}

/** Files uploaded for a message that was never sent. */
export async function eraseUnsentFiles(now = Date.now()): Promise<number> {
    let erased = 0;
    for (;;) {
        const { data, error } = await supabaseAdmin.from('attachments').select('id, bucket, object_path')
            .is('message_id', null).in('lifecycle_status', ['pending', 'uploaded'])
            .lte('expires_at', new Date(now - DAY_MS).toISOString()).limit(BATCH);
        check(error);
        if (!data?.length) return erased;
        await removeFiles(data as StoredFile[]);
        check((await supabaseAdmin.from('attachments').delete().in('id', data.map((file: any) => file.id)).is('message_id', null)).error);
        erased += data.length;
        if (data.length < BATCH) return erased;
    }
}

/** Reports are kept for 12 months, as the privacy page says. */
export async function eraseOldReports(now = Date.now()): Promise<void> {
    check((await supabaseAdmin.from('content_reports').delete().lte('created_at', reportCutoff(now))).error);
}

/** The chats where nobody but this person ever was: «Para mí». */
async function chatsAlone(userId: string): Promise<string[]> {
    const { data: mine, error } = await supabaseAdmin
        .from('conversation_participants').select('conversation_id, conversations!inner(conversation_type)')
        .eq('user_id', userId).eq('conversations.conversation_type', 'direct');
    check(error);
    const ids = (mine || []).map((row: any) => row.conversation_id as string);
    if (ids.length === 0) return [];
    const { data: others, error: othersError } = await supabaseAdmin
        .from('conversation_participants').select('conversation_id').in('conversation_id', ids).neq('user_id', userId);
    check(othersError);
    const shared = new Set((others || []).map((row: any) => row.conversation_id));
    return ids.filter((id) => !shared.has(id));
}

/**
 * What a deleted account wrote only for itself: its notes in «Para mí» and its
 * own commitments. What was shared with someone else is also theirs and stays.
 */
export async function erasePrivateNotes(userId: string): Promise<void> {
    const alone = await chatsAlone(userId);
    const at = new Date().toISOString();
    if (alone.length) {
        check((await supabaseAdmin.from('messages')
            .update({ deleted_at: at, deleted_by_user_id: userId, deletion_reason: 'account_deleted' })
            .in('conversation_id', alone).eq('sender_id', userId).is('deleted_at', null)).error);
        check((await supabaseAdmin.from('attachments').update({ lifecycle_status: 'tombstoned', tombstoned_at: at })
            .in('context_conversation_id', alone).eq('created_by_user_id', userId).eq('lifecycle_status', 'attached')).error);
    }

    const isPrivate = (chat: string | null) => !chat || alone.includes(chat);
    const own = [];
    for (let from = 0; ; from += 1000) {
        const { data, error } = await supabaseAdmin.from('commitments')
            .select('id, assigned_to_user_id, conversation_id, group_conversation_id, proposal_id')
            .eq('owner_user_id', userId).order('id').range(from, from + 999);
        check(error);
        own.push(...(data || []));
        if ((data || []).length < 1000) break;
    }
    const mine = own.filter((row: any) => (!row.assigned_to_user_id || row.assigned_to_user_id === userId)
        && isPrivate(row.conversation_id) && isPrivate(row.group_conversation_id));
    for (let i = 0; i < mine.length; i += BATCH) {
        const part = mine.slice(i, i + BATCH);
        check((await supabaseAdmin.from('commitments').update({
            title: ERASED_TITLE, description: null, expected_result: null, next_action: null, meta: {}, archived_at: at,
        }).in('id', part.map((row: any) => row.id))).error);
        const proposals = part.map((row: any) => row.proposal_id).filter(Boolean);
        if (proposals.length) {
            check((await supabaseAdmin.from('commitment_proposals')
                .update({ title: ERASED_TITLE, description: null, expected_result: null })
                .in('id', proposals).eq('proposed_by_user_id', userId)).error);
        }
    }
}

const ACCOUNT_RETRY_DAYS = 30;

/** Accounts deleted lately are gone over again, in case a step failed that day. */
export async function eraseDeletedAccounts(now = Date.now()): Promise<void> {
    const { data, error } = await supabaseAdmin.from('profiles').select('id')
        .gte('deleted_at', new Date(now - ACCOUNT_RETRY_DAYS * DAY_MS).toISOString());
    check(error);
    for (const account of data || []) await erasePrivateNotes(account.id);
}
