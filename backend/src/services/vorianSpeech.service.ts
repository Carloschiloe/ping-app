import { getVoiceProvider } from './voiceSettings.service';
import { recordAiUsage } from './aiUsage.service';

// Vorian's own voice for short phrases the phone reads out by itself
// (driving mode). The same Google voice the live assistant uses, chosen in
// vorian.app/admin. The phone keeps each phrase, so a repeated one is paid once.

export const MAX_SPOKEN_CHARS = 600;
const TTS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

export function speechModel(): string {
    return process.env.GEMINI_TTS_MODEL?.trim() || 'gemini-3.8-flash-tts';
}

export class VorianSpeechError extends Error {
    constructor(public readonly code: 'not_configured' | 'provider_failed' | 'empty_audio') { super(code); }
}

/** Where the pieces of a phrase go as Google sends them. */
export interface SpeechSink {
    /** Before the first piece: the sound's sample rate (bare 16-bit mono) and the voice. */
    start(sampleRate: number, voice: string): void;
    piece(pcm: Buffer): void;
}

/**
 * One phrase in Vorian's voice, piece by piece as Google makes it (streamed):
 * the first sound is ready in about 1.5 s instead of the whole phrase in 3 to
 * 5 s, so the phone can start playing it while the rest is still coming.
 * Rejects only when no sound came at all.
 */
export async function streamVorianSpeech(text: string, userId: string, sink: SpeechSink, baseFetch: typeof fetch = fetch): Promise<void> {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key) throw new VorianSpeechError('not_configured');
    const { geminiVoice } = await getVoiceProvider();
    const model = speechModel();
    const res = await baseFetch(`${TTS_URL}/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [{ parts: [{ text: text.slice(0, MAX_SPOKEN_CHARS) }] }],
            generationConfig: {
                responseModalities: ['AUDIO'],
                speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: geminiVoice } } },
            },
        }),
        signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok || !res.body) throw new VorianSpeechError('provider_failed');
    let started = false;
    let usage: any = {};
    let pending = '';
    const handle = (event: string) => {
        const data = /^data: (.*)$/ms.exec(event.trim())?.[1];
        if (!data) return;
        let chunk: any;
        try { chunk = JSON.parse(data); } catch { return; }
        for (const part of chunk?.candidates?.[0]?.content?.parts ?? []) {
            if (!part?.inlineData?.data) continue;
            const mime = String(part.inlineData.mimeType ?? '');
            let pcm = Buffer.from(String(part.inlineData.data), 'base64');
            if (mime.includes('wav') && pcm.subarray(0, 4).toString() === 'RIFF') pcm = pcm.subarray(44);
            if (!started) { sink.start(sampleRateOf(mime), geminiVoice); started = true; }
            sink.piece(pcm);
        }
        if (chunk?.usageMetadata) usage = chunk.usageMetadata;
    };
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    try {
        for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            pending += decoder.decode(value, { stream: true }).replace(/\r/g, '');
            let cut: number;
            while ((cut = pending.indexOf('\n\n')) >= 0) {
                handle(pending.slice(0, cut));
                pending = pending.slice(cut + 2);
            }
        }
        if (pending.trim()) handle(pending);
    } catch (error) {
        if (!started) throw new VorianSpeechError('provider_failed');
        throw error;
    } finally {
        if (started) {
            recordAiUsage({
                feature: 'voz_conducir',
                model,
                userId,
                usage: { inputTokens: Number(usage.promptTokenCount) || 0, audioOutputTokens: Number(usage.candidatesTokenCount) || 0 },
            });
        }
    }
    if (!started) throw new VorianSpeechError('empty_audio');
}

/** One phrase in Vorian's voice, as a whole WAV file (kept on the phone for phrases said often). */
export async function speakAsVorian(text: string, userId: string, baseFetch: typeof fetch = fetch): Promise<{ audio: Buffer; voice: string }> {
    const pieces: Buffer[] = [];
    let rate = 24000;
    let voice = '';
    await streamVorianSpeech(text, userId, {
        start(sampleRate, chosen) { rate = sampleRate; voice = chosen; },
        piece(pcm) { pieces.push(pcm); },
    }, baseFetch);
    return { audio: wavFromPcm(Buffer.concat(pieces), rate), voice };
}

function sampleRateOf(mime: string): number {
    const match = /rate=(\d+)/.exec(mime);
    return match ? Number(match[1]) : 24000;
}

/** Google may send bare 16-bit mono samples; the phone needs a WAV header to play them. */
export function wavFromPcm(pcm: Buffer, sampleRate: number): Buffer {
    const header = Buffer.alloc(44);
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + pcm.length, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE(sampleRate * 2, 28);
    header.writeUInt16LE(2, 32);
    header.writeUInt16LE(16, 34);
    header.write('data', 36);
    header.writeUInt32LE(pcm.length, 40);
    return Buffer.concat([header, pcm]);
}
