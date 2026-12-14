import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/voiceSettings.service', () => ({
    getVoiceProvider: async () => ({ provider: 'gemini', geminiVoice: 'Aoede', geminiAvailable: true }),
}));

import { speakAsVorian, streamVorianSpeech, VorianSpeechError, wavFromPcm } from '../src/services/vorianSpeech.service';

const original = process.env.GEMINI_API_KEY;
afterEach(() => { process.env.GEMINI_API_KEY = original; });

describe('driving mode: Vorian speaks with its own voice', () => {
    it('asks Google for the chosen voice and returns a playable WAV', async () => {
        process.env.GEMINI_API_KEY = 'test-key';
        const first = Buffer.alloc(4800, 1);
        const second = Buffer.alloc(2400, 2);
        let sent: any = null;
        let url = '';
        const piece = (data: Buffer, usage?: object) => `data: ${JSON.stringify({
            candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: data.toString('base64') } }] } }],
            ...(usage ? { usageMetadata: usage } : {}),
        })}\r\n\r\n`;
        const fakeFetch = (async (target: string, init: any) => {
            url = target;
            sent = JSON.parse(init.body);
            return new Response(piece(first) + piece(second, { promptTokenCount: 10, candidatesTokenCount: 50 }), { status: 200 });
        }) as unknown as typeof fetch;
        const { audio, voice } = await speakAsVorian('¿Te lo pongo?', 'user-1', fakeFetch);
        // Asked in pieces (faster) and put back together in order.
        expect(url).toContain(':streamGenerateContent?alt=sse');
        expect(audio.subarray(44)).toEqual(Buffer.concat([first, second]));
        const pcm = Buffer.concat([first, second]);
        expect(voice).toBe('Aoede');
        expect(sent.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Aoede');
        expect(sent.contents[0].parts[0].text).toBe('¿Te lo pongo?');
        expect(audio.subarray(0, 4).toString()).toBe('RIFF');
        expect(audio.length).toBe(44 + pcm.length);
    });

    it('fails clearly without the key or when Google fails, so the phone uses its own reader', async () => {
        delete process.env.GEMINI_API_KEY;
        await expect(speakAsVorian('Hola', 'u')).rejects.toBeInstanceOf(VorianSpeechError);
        process.env.GEMINI_API_KEY = 'test-key';
        const failing = (async () => new Response('{}', { status: 500 })) as unknown as typeof fetch;
        await expect(speakAsVorian('Hola', 'u', failing)).rejects.toMatchObject({ code: 'provider_failed' });
    });

    it('writes a correct WAV header', () => {
        const wav = wavFromPcm(Buffer.alloc(100), 24000);
        expect(wav.readUInt32LE(24)).toBe(24000);
        expect(wav.readUInt32LE(40)).toBe(100);
    });

    it('hands each piece over as it comes, so the phone can play while the rest arrives', async () => {
        process.env.GEMINI_API_KEY = 'test-key';
        const piece = (data: Buffer) => `data: ${JSON.stringify({
            candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: data.toString('base64') } }] } }],
        })}\r\n\r\n`;
        const encoder = new TextEncoder();
        const text = piece(Buffer.alloc(10, 1)) + piece(Buffer.alloc(6, 2));
        // Cut in odd places, the way a network delivers it.
        const cuts = [text.slice(0, 37), text.slice(37, 120), text.slice(120)];
        const fakeFetch = (async () => new Response(new ReadableStream({
            start(controller) { for (const cut of cuts) controller.enqueue(encoder.encode(cut)); controller.close(); },
        }), { status: 200 })) as unknown as typeof fetch;
        const seen: string[] = [];
        await streamVorianSpeech('Hola', 'u', {
            start(rate, voice) { seen.push(`start ${rate} ${voice}`); },
            piece(pcm) { seen.push(`piece ${pcm.length}`); },
        }, fakeFetch);
        expect(seen).toEqual(['start 24000 Aoede', 'piece 10', 'piece 6']);
    });

    it('says clearly when Google sent no sound at all', async () => {
        process.env.GEMINI_API_KEY = 'test-key';
        const empty = (async () => new Response('data: {}\n\n', { status: 200 })) as unknown as typeof fetch;
        await expect(streamVorianSpeech('Hola', 'u', { start() {}, piece() {} }, empty)).rejects.toMatchObject({ code: 'empty_audio' });
    });
});
