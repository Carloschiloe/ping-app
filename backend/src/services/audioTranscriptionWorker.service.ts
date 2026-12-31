import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unlink, writeFile } from 'node:fs/promises';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { QueuePace } from '../utils/queuePace';
import {
    isTranscriptionConfigured,
    transcribeAudioDetailed,
    TranscriptionProviderError,
} from './transcription.service';

const WORKER_ID = randomUUID();
const SWEEP_INTERVAL_MS = 30_000;
const MAX_JOBS_PER_SWEEP = 5;
const MAX_AUDIO_BYTES = 20 * 1024 * 1024;

type JobRow = {
    id: string;
    attachment_id: string;
    status: 'pending' | 'processing' | 'completed' | 'failed' | 'cancelled';
    transcript_text: string | null;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isClaimedJob(value: unknown, expectedStatus: JobRow['status']): value is JobRow {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const row = value as Partial<JobRow>;
    return typeof row.id === 'string'
        && UUID_PATTERN.test(row.id)
        && typeof row.attachment_id === 'string'
        && UUID_PATTERN.test(row.attachment_id)
        && row.status === expectedStatus;
}

type JobContext = {
    attachment_id: string;
    message_id: string;
    conversation_id: string;
    bucket: string;
    object_path: string;
    mime_type: string;
    size_bytes: number;
    attachment_lifecycle: string;
    message_deleted_at: string | null;
    conversation_deleted_at: string | null;
    transcript_text: string | null;
    pipeline_version: string;
};

const pace = new QueuePace();
let sweepRunning = false;
let interval: NodeJS.Timeout | null = null;

function rpcRow<T>(data: T | T[] | null): T | null {
    return Array.isArray(data) ? data[0] ?? null : data;
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T | null> {
    const { data, error } = await supabaseAdmin.rpc(name, args);
    if (error) throw new Error(`${name}:${error.code || 'database_error'}`);
    return rpcRow(data) as T | null;
}

async function contextFor(jobId: string, phase: 'transcription' | 'analysis') {
    return rpc<JobContext>('get_audio_transcription_context', {
        p_job_id: jobId,
        p_worker_id: WORKER_ID,
        p_phase: phase,
    });
}

function isActiveAudio(context: JobContext | null): context is JobContext {
    return Boolean(
        context
        && context.attachment_lifecycle === 'attached'
        && context.message_deleted_at === null
        && context.conversation_deleted_at === null
        && context.mime_type.startsWith('audio/')
        && Number.isFinite(Number(context.size_bytes))
        && Number(context.size_bytes) > 0
        && Number(context.size_bytes) <= MAX_AUDIO_BYTES
    );
}

function extensionForMime(mimeType: string) {
    const extensions: Record<string, string> = {
        'audio/aac': 'aac',
        'audio/m4a': 'm4a',
        'audio/mpeg': 'mp3',
        'audio/mp4': 'm4a',
        'audio/wav': 'wav',
    };
    return extensions[mimeType] || 'audio';
}

async function cancel(jobId: string, code: string) {
    await rpc('cancel_audio_transcription_job', {
        p_job_id: jobId,
        p_worker_id: WORKER_ID,
        p_error_code: code,
    });
}

function isStaleAudioJobError(error: unknown) {
    return error instanceof Error
        && /^(?:cancel_audio_transcription_job|complete_audio_transcription_job|fail_audio_transcription_job|complete_audio_transcription_analysis|fail_audio_transcription_analysis):(?:P0002|55000)$/.test(error.message);
}

export async function processNextAudioTranscriptionJob(): Promise<boolean> {
    if (!isTranscriptionConfigured()) return false;

    const claimed = await rpc<unknown>('claim_audio_transcription_job', { p_worker_id: WORKER_ID });
    // PostgreSQL can return a NULL composite for an empty queue. Depending on
    // PostgREST's composite serialization, that may arrive as an object whose
    // fields are all null, which is truthy in JavaScript. Validate its shape
    // before using the claimed identifier in more RPCs.
    if (!isClaimedJob(claimed, 'processing')) return false;
    pace.busy();
    const job = claimed;

    let temporaryFile: string | undefined;
    try {
        const context = await contextFor(job.id, 'transcription');
        // The lease may have expired or the row may have been removed after
        // claim. A missing context means this worker no longer has a safe row
        // to mutate, so avoid cascading cancel/fail RPCs for a stale claim.
        if (!context) return true;
        const cancellationCode = context && !String(context.mime_type).startsWith('audio/')
            ? 'unsupported_mime'
            : 'source_unavailable';
        if (!isActiveAudio(context)) {
            if (cancellationCode === 'unsupported_mime') {
                await rpc('fail_audio_transcription_job', {
                    p_job_id: job.id,
                    p_worker_id: WORKER_ID,
                    p_error_code: cancellationCode,
                    p_retryable: false,
                });
                return true;
            }
            await cancel(job.id, cancellationCode);
            return true;
        }

        const { data: audioBlob, error: downloadError } = await supabaseAdmin.storage
            .from(context.bucket)
            .download(context.object_path);
        if (downloadError || !audioBlob) {
            await rpc('fail_audio_transcription_job', {
                p_job_id: job.id,
                p_worker_id: WORKER_ID,
                p_error_code: 'storage_unavailable',
                p_retryable: true,
            });
            return true;
        }

        const bytes = Buffer.from(await audioBlob.arrayBuffer());
        if (bytes.byteLength === 0 || bytes.byteLength > MAX_AUDIO_BYTES) {
            await rpc('fail_audio_transcription_job', {
                p_job_id: job.id,
                p_worker_id: WORKER_ID,
                p_error_code: 'invalid_audio_size',
                p_retryable: false,
            });
            return true;
        }

        temporaryFile = join(
            tmpdir(),
            `ping_audio_${job.id}_${randomUUID()}.${extensionForMime(context.mime_type)}`,
        );
        await writeFile(temporaryFile, bytes, { flag: 'wx' });
        const result = await transcribeAudioDetailed(temporaryFile);

        // PostgreSQL revalidates message, conversation and attachment here.
        // If a tombstone won the race, it cancels the job and discards text.
        await rpc('complete_audio_transcription_job', {
            p_job_id: job.id,
            p_worker_id: WORKER_ID,
            p_transcript_text: result.text,
            p_language_detected: result.languageDetected,
        });
        return true;
    } catch (error) {
        // A missing row or lost lease is already terminal for this attempt.
        // Retrying a state transition with the same stale lease only creates
        // another database error and cannot recover the job.
        if (isStaleAudioJobError(error)) return true;
        if (error instanceof TranscriptionProviderError) {
            await rpc('fail_audio_transcription_job', {
                p_job_id: job.id,
                p_worker_id: WORKER_ID,
                p_error_code: error.code,
                p_retryable: error.retryable,
            }).catch(() => undefined);
            return true;
        }
        await rpc('fail_audio_transcription_job', {
            p_job_id: job.id,
            p_worker_id: WORKER_ID,
            p_error_code: 'worker_error',
            p_retryable: true,
        }).catch(() => undefined);
        return true;
    } finally {
        if (temporaryFile) await unlink(temporaryFile).catch(() => undefined);
    }
}

export async function processNextAudioAnalysisJob(): Promise<boolean> {
    const claimed = await rpc<unknown>('claim_audio_transcription_analysis', { p_worker_id: WORKER_ID });
    if (!isClaimedJob(claimed, 'completed')) return false;
    pace.busy();
    const job = claimed;

    try {
        const context = await contextFor(job.id, 'analysis');
        if (!context) return true;
        if (!isActiveAudio(context) || !context.transcript_text) {
            await cancel(job.id, 'source_unavailable');
            return true;
        }

        const { data: sourceMessage, error: sourceMessageError } = await supabaseAdmin
            .from('messages')
            .select('metadata')
            .eq('id', context.message_id)
            .maybeSingle();
        if (sourceMessageError) throw sourceMessageError;
        const clientTimeZone = typeof sourceMessage?.metadata?.clientTimeZone === 'string'
            ? sourceMessage.metadata.clientTimeZone
            : undefined;

        // Dynamic import avoids making the canonical message writer depend on
        // worker module initialization while retaining the same understanding.
        const { analyzeAndSuggestTask } = await import('./message.service');
        const suggestion = await analyzeAndSuggestTask(
            context.message_id,
            context.transcript_text,
            undefined,
            undefined,
            context.conversation_id,
            { persist: false, timeZone: clientTimeZone },
        );

        await rpc('complete_audio_transcription_analysis', {
            p_job_id: job.id,
            p_worker_id: WORKER_ID,
            p_suggested_task: suggestion,
        });
        return true;
    } catch (error) {
        if (isStaleAudioJobError(error)) return true;
        await rpc('fail_audio_transcription_analysis', {
            p_job_id: job.id,
            p_worker_id: WORKER_ID,
            p_error_code: 'analysis_error',
            p_retryable: true,
        }).catch(() => undefined);
        return true;
    }
}

export async function runAudioTranscriptionSweep() {
    if (sweepRunning) return;
    sweepRunning = true;
    try {
        for (let index = 0; index < MAX_JOBS_PER_SWEEP; index += 1) {
            if (!(await processNextAudioAnalysisJob())) break;
        }
        let transcriptionAttempted = false;
        for (let index = 0; index < MAX_JOBS_PER_SWEEP; index += 1) {
            if (!(await processNextAudioTranscriptionJob())) break;
            transcriptionAttempted = true;
        }
        // A job completed by this worker can be analyzed in the same sweep.
        // If no transcription was claimed, the earlier analysis pass already
        // observed an empty queue, so avoid a redundant third claim.
        if (transcriptionAttempted) {
            for (let index = 0; index < MAX_JOBS_PER_SWEEP; index += 1) {
                if (!(await processNextAudioAnalysisJob())) break;
            }
        }
    } finally {
        sweepRunning = false;
    }
}

function sweepSoon() {
    queueMicrotask(() => {
        runAudioTranscriptionSweep().catch((error) => {
            console.error('[AudioWorker] Sweep failed', {
                errorType: error instanceof Error ? error.name : 'UnknownError',
            });
        });
    });
}

/** A new audio is waiting. */
export function wakeAudioTranscriptionWorker() {
    pace.busy();
    sweepSoon();
}

export function startAudioTranscriptionWorker() {
    if (interval) return;
    wakeAudioTranscriptionWorker();
    interval = setInterval(() => { if (pace.due()) sweepSoon(); }, SWEEP_INTERVAL_MS);
    interval.unref?.();
}
