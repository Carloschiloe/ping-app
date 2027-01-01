import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The whole driving mode with a pretend phone: the person asks out loud and
// the message goes out as it was said.
const phone = vi.hoisted(() => ({
    listeners: new Map<string, Set<(body: any) => void>>(),
    says: [] as string[],
    sent: vi.fn(async (_path: string, _body: any) => ({})),
    spoken: [] as string[],
    stop: vi.fn(),
}));

vi.mock('react-native', () => ({ Platform: { OS: 'android', Version: 34 }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-speech-recognition', () => {
    const handlers = new Map<string, Set<(event: any) => void>>();
    return { ExpoSpeechRecognitionModule: {
        addListener: (name: string, run: any) => {
            if (!handlers.has(name)) handlers.set(name, new Set());
            handlers.get(name)!.add(run);
            return { remove: () => handlers.get(name)!.delete(run) };
        },
        start: () => { const words = phone.says.shift(); if (words) setTimeout(() => [...(handlers.get('result') ?? [])].forEach((run) => run({ isFinal: true, results: [{ transcript: words }] })), 50); },
        abort: () => undefined,
    } };
});
vi.mock('../modules/vorian-alarm', () => {
    const emit = (name: string, body: any) => [...(phone.listeners.get(name) ?? [])].forEach((run) => run(body));
    return { hasDrivingMode: () => true, drivingNative: {
        start: () => true, stop: phone.stop, route: () => 'phone', canPlayStream: () => false,
        beginDialog: () => Promise.resolve('phone'), endDialog: () => undefined,
        hasTimers: () => false, startTimer: () => true, clearTimer: () => undefined,
        speak: (text: string, id: string) => { phone.spoken.push(text); setTimeout(() => emit('onDrivingSpeechDone', { id, ok: true }), 2500); },
        play: (_uri: string, id: string) => { setTimeout(() => emit('onDrivingPlaybackDone', { id, ok: true }), 100); }, stopSpeaking: () => undefined,
        on: (name: string, run: any) => {
            if (!phone.listeners.has(name)) phone.listeners.set(name, new Set());
            phone.listeners.get(name)!.add(run);
            return () => phone.listeners.get(name)!.delete(run);
        },
    } };
});
vi.mock('expo-file-system', () => ({
    Paths: { cache: '/' },
    Directory: class { exists = true; create() {} list() { return []; } },
    File: class { exists = false; size = 0; uri = ''; textSync() { return ''; } create() {} write() {} delete() {} },
}));
vi.mock('../src/api/client', () => ({
    API_URL: 'https://x/api', getAuthHeaders: async () => ({}),
    apiClient: {
        get: async (path: string) => {
            return path.endsWith('/latest') ? { latest: 'a' } : { conversations: [{ id: 'c1', otherUser: { full_name: 'Alejandra Pérez' } }] };
        },
        post: phone.sent, patch: vi.fn(async () => undefined),
    },
}));
vi.mock('../src/lib/supabase', () => {
    const channel: any = { on: () => channel, subscribe: () => channel };
    return { supabase: { channel: () => channel, removeChannel: vi.fn() }, setSessionKeptAlive: vi.fn() };
});
vi.mock('../src/lib/privateFiles', () => ({ resolveAttachmentUrl: vi.fn(), resolvePrivateFileUrl: vi.fn() }));
vi.mock('../src/utils/handsFreeCall', () => ({ placeHandsFreeCall: vi.fn() }));
vi.mock('../src/utils/callInBackground', () => ({ drivingHolds: vi.fn() }));
vi.mock('../src/utils/appTelemetry', () => ({ reportAppError: vi.fn() }));
vi.mock('../src/utils/synchronization', () => ({ createClientMessageId: () => 'id' }));
vi.mock('../src/utils/drivingAccount', () => ({ isDrivingAccount: () => true, onDrivingAccountExit: () => () => undefined }));
vi.mock('../src/utils/timeZone', () => ({ getDeviceTimeZone: () => 'America/Santiago' }));

import { isDriving, startDriving, stopDriving } from '../src/utils/drivingMode';

async function drive(...says: string[]) {
    phone.says = says;
    await startDriving('u1');
    await vi.advanceTimersByTimeAsync(90_000);
}

describe('driving mode: asking for a message out loud', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
        phone.spoken = [];
        phone.sent.mockClear();
        phone.stop.mockClear();
    });
    afterEach(async () => { await stopDriving(); await vi.advanceTimersByTimeAsync(120_000); vi.useRealTimers(); vi.unstubAllGlobals(); });

    it.each([
        ['all at once', ['Hola Vorian, dile a Alejandra que ya llegué', 'Sí'], 'Ya llegué'],
        ['step by step', ['Vorian', 'Envíale un mensaje a Alejandra', 'Que ya llegué a la casa', 'Sí'], 'Ya llegué a la casa'],
        ['only the words', ['Vorian', 'Mensaje para Alejandra', 'Ya llegué', 'Sí'], 'Ya llegué'],
        ['a message that says "después"', ['Vorian', 'Mándale un mensaje a Alejandra', 'Que lo vemos después', 'Sí'], 'Lo vemos después'],
        ['agreeing with other words', ['Vorian', 'Mándale a Alejandra un mensaje que diga que voy atrasado', 'Sí, está bien'], 'Voy atrasado'],
        ['the message is "voy manejando"', ['Vorian', 'Mándale un mensaje a la Ale', 'Voy manejando', 'Envíalo por favor'], 'Voy manejando'],
        ['something added', ['Vorian, dile a Alejandra que voy en camino', 'Agrégale que llego a las cinco', 'Sí, señor'], 'Voy en camino. Llego a las cinco'],
    ])('%s: it is sent and driving mode stays on', async (_how, says, text) => {
        await drive(...says);
        expect(phone.sent).toHaveBeenCalledTimes(1);
        expect(phone.sent.mock.calls[0].slice(0, 2)).toEqual(['/conversations/c1/messages', { text, client_message_id: 'id' }]);
        expect(phone.spoken.at(-1)).toBe('Listo, enviado.');
        expect(isDriving()).toBe(true);
    });

    it.each([['Vorian, ya llegué'], ['Vorian, termina el modo conducir'], ['Vorian, por favor apaga el modo auto']])('"%s" does end it', async (said) => {
        await drive(said);
        expect(isDriving()).toBe(false);
        expect(phone.sent).not.toHaveBeenCalled();
    });
});
