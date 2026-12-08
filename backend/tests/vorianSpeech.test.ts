import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/services/voiceSettings.service', () => ({
    getVoiceProvider: async () => ({ provider: 'gemini', geminiVoice: 'Aoede', geminiAvailable: true }),
}));

import { speakAsVorian, VorianSpeechError, wavFromPcm } from '../src/services/vorianSpeech.service';

const original = process.env.GEMINI_API_KEY;
afterEach(() => { process.env.GEMINI_API_KEY = original; });

describe('driving mode: Vorian speaks with its own voice', () => {
    it('asks Google for the chosen voice and returns a playable WAV', async () => {
        process.env.GEMINI_API_KEY = 'test-key';
        const pcm = Buffer.alloc(4800);
        let sent: any = null;
        const fakeFetch = (async (_url: string, init: any) => {
            sent = JSON.parse(init.body);
            return new Response(JSON.stringify({
                candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }],
                usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 50 },
            }), { status: 200 });
        }) as unknown as typeof fetch;
        const { audio, voice } = await speakAsVorian('¿Te lo pongo?', 'user-1', fakeFetch);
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
});
