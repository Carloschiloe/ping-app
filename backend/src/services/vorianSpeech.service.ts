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

/**
 * One phrase in Vorian's voice, as a WAV file. Asked of Google in pieces
 * (streamed) and put back together here: the same audio arrives about two
 * seconds sooner than asking for it whole (measured 3.0 s against 4.9 s for
 * a seven-second phrase).
 */
export async function speakAsVorian(text: string, userId: string, baseFetch: typeof fetch = fetch): Promise<{ audio: Buffer; voice: string }> {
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
    if (!res.ok) throw new VorianSpeechError('provider_failed');
    const pieces: Buffer[] = [];
    let mime = '';
    let usage: any = {};
    for (const event of (await res.text()).replace(/\r/g, '').split('\n\n')) {
        const data = /^data: (.*)$/ms.exec(event.trim())?.[1];
        if (!data) continue;
        let chunk: any;
        try { chunk = JSON.parse(data); } catch { continue; }
        for (const part of chunk?.candidates?.[0]?.content?.parts ?? []) {
            if (!part?.inlineData?.data) continue;
            pieces.push(Buffer.from(String(part.inlineData.data), 'base64'));
            mime ||= String(part.inlineData.mimeType ?? '');
        }
        if (chunk?.usageMetadata) usage = chunk.usageMetadata;
    }
    if (pieces.length === 0) throw new VorianSpeechError('empty_audio');
    const raw = Buffer.concat(pieces);
    const audio = mime.includes('wav') ? raw : wavFromPcm(raw, sampleRateOf(mime));
    recordAiUsage({
        feature: 'voz_conducir',
        model,
        userId,
        usage: { inputTokens: Number(usage.promptTokenCount) || 0, audioOutputTokens: Number(usage.candidatesTokenCount) || 0 },
    });
    return { audio, voice: geminiVoice };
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
