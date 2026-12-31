import { supabaseAdmin } from '../lib/supabaseAdmin';
import { eraseForgottenFacts } from './memoryFacts.service';
import { eraseDeletedAccounts, eraseDeletedMessages, eraseOldReports, eraseUnsentFiles } from './erasure.service';
import { RECORDINGS_BUCKET } from './meetings/meetingRecording.service';

// What Vorian must stop keeping, erased on time:
//   - the word-for-word text of a recorded call, 90 days after it was made
//     (the summary and what was agreed stay);
//   - the audio of a call already summarised, if erasing it failed that day;
//   - what someone asked Vorian to forget before forgetting really erased;
//   - what was deleted, never sent or is past its date (erasure.service).
// Every step can run again without harm, and one that fails waits for the next pass.

export const TRANSCRIPT_DAYS = 90;
const DAY_MS = 24 * 3600 * 1000;
const BATCH = 100;
const AUDIO_RETRY_DAYS = 7;

/** The words quoted from the call go with its text; what was agreed stays. */
export function withoutQuotes(analysis: any): any {
    if (!Array.isArray(analysis?.commitments)) return analysis;
    return { ...analysis, commitments: analysis.commitments.map((c: any) => ({ ...c, quote: null })) };
}

export async function eraseOldTranscripts(now = Date.now()): Promise<number> {
    let erased = 0;
    const due = () => supabaseAdmin.from('calls').select('id, analysis').not('transcript', 'is', null).limit(BATCH);
    for (const batch of [
        () => due().lte('transcript_delete_after', new Date(now).toISOString()),
        // Written before calls had an erasing date.
        () => due().is('transcript_delete_after', null).lte('created_at', new Date(now - TRANSCRIPT_DAYS * DAY_MS).toISOString()),
    ]) {
        for (;;) {
            const { data, error } = await batch();
            if (error) throw error;
            for (const call of data || []) {
                const { error: updateError } = await supabaseAdmin.from('calls')
                    .update({ transcript: null, ...(call.analysis ? { analysis: withoutQuotes(call.analysis) } : {}) })
                    .eq('id', call.id);
                if (updateError) throw updateError;
                erased += 1;
            }
            if ((data || []).length < BATCH) break;
        }
    }
    return erased;
}

/** Erasing a file that is already gone does nothing, so the last days are simply tried again. */
export async function eraseLeftoverAudio(now = Date.now()): Promise<void> {
    const { data, error } = await supabaseAdmin.from('meeting_jobs').select('tracks')
        .in('status', ['processed', 'failed', 'cancelled'])
        .gte('updated_at', new Date(now - AUDIO_RETRY_DAYS * DAY_MS).toISOString());
    if (error) throw error;
    const paths = (data || []).flatMap((job: any) => Object.values(job.tracks || {}).map((t: any) => t?.path)).filter(Boolean) as string[];
    for (let i = 0; i < paths.length; i += BATCH) {
        const { error: removeError } = await supabaseAdmin.storage.from(RECORDINGS_BUCKET).remove(paths.slice(i, i + BATCH));
        if (removeError) throw removeError;
    }
}

let running = false;

export async function runPrivacyRetention(): Promise<void> {
    if (running) return;
    running = true;
    try {
        const done: Record<string, number> = {};
        for (const [name, step] of [
            ['transcripts', eraseOldTranscripts], ['audio', eraseLeftoverAudio], ['facts', eraseForgottenFacts],
            // Accounts first: their notes become deleted messages, erased right after.
            ['accounts', eraseDeletedAccounts], ['reports', eraseOldReports], ['messages', eraseDeletedMessages], ['unsent', eraseUnsentFiles],
        ] as Array<[string, () => Promise<number | void>]>) {
            try {
                done[name] = (await step()) || 0;
            } catch (error: any) {
                // Never the content: only which step and why.
                console.error('[Privacy] Erasing failed, tried again later', { step: name, code: error?.code ?? error?.message ?? 'unknown' });
            }
        }
        if (Object.values(done).some(Boolean)) console.info('[Privacy] Erased', done);
    } finally {
        running = false;
    }
}
