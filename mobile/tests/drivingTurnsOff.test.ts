import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The whole driving mode with a pretend phone: when it stops working, it says
// why and turns itself off.
const phone = vi.hoisted(() => ({
    listeners: new Map<string, Set<(body: any) => void>>(),
    speechError: null as string | null,
    routeAnswers: true,
    serverUp: true,
    spoken: [] as string[],
    stop: vi.fn(),
    reported: [] as string[],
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
        start: () => { if (phone.speechError) setTimeout(() => [...(handlers.get('error') ?? [])].forEach((run) => run({ error: phone.speechError })), 50); },
        abort: () => undefined,
    } };
});
vi.mock('../modules/vorian-alarm', () => {
    const emit = (name: string, body: any) => [...(phone.listeners.get(name) ?? [])].forEach((run) => run(body));
    return { hasDrivingMode: () => true, drivingNative: {
        start: () => true, stop: phone.stop, route: () => 'phone', canPlayStream: () => false,
        beginDialog: () => (phone.routeAnswers ? Promise.resolve('phone') : new Promise(() => undefined)), endDialog: () => undefined,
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
            if (!phone.serverUp) throw new Error('Network request failed');
            return path.endsWith('/latest') ? { latest: 'a' } : { conversations: [] };
        },
        post: vi.fn(), patch: vi.fn(async () => undefined),
    },
}));
vi.mock('../src/lib/supabase', () => {
    const channel: any = { on: () => channel, subscribe: () => channel };
    return { supabase: { channel: () => channel, removeChannel: vi.fn() }, setSessionKeptAlive: vi.fn() };
});
vi.mock('../src/lib/privateFiles', () => ({ resolveAttachmentUrl: vi.fn(), resolvePrivateFileUrl: vi.fn() }));
vi.mock('../src/utils/handsFreeCall', () => ({ placeHandsFreeCall: vi.fn() }));
vi.mock('../src/utils/callInBackground', () => ({ drivingHolds: vi.fn() }));
vi.mock('../src/utils/appTelemetry', () => ({ reportAppError: (error: Error) => { phone.reported.push(error.message); } }));
vi.mock('../src/utils/synchronization', () => ({ createClientMessageId: () => 'id' }));
vi.mock('../src/utils/drivingAccount', () => ({ isDrivingAccount: () => true, onDrivingAccountExit: () => () => undefined }));
vi.mock('../src/utils/timeZone', () => ({ getDeviceTimeZone: () => 'America/Santiago' }));

import { getDrivingState, isDriving, simulateIncoming, startDriving, stopDriving } from '../src/utils/drivingMode';

const minutes = (n: number) => vi.advanceTimersByTimeAsync(n * 60_000);

describe('driving mode turns itself off', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
        Object.assign(phone, { speechError: null, routeAnswers: true, serverUp: true, spoken: [], reported: [] });
        phone.stop.mockClear();
    });
    afterEach(async () => { await stopDriving(); await minutes(2); vi.useRealTimers(); vi.unstubAllGlobals(); });

    it('stays on while it works', async () => {
        await startDriving('u1');
        await minutes(60);
        expect(isDriving()).toBe(true);
        expect(phone.stop).not.toHaveBeenCalled();
    });

    it('without the microphone: says it, turns off and leaves the reason on the screen', async () => {
        phone.speechError = 'not-allowed';
        await startDriving('u1');
        await minutes(3);
        expect(isDriving()).toBe(false);
        expect(phone.stop).toHaveBeenCalledTimes(1);
        expect(phone.spoken.at(-1)).toContain('micrófono');
        expect(getDrivingState()).toMatchObject({ phase: 'off', error: expect.stringContaining('Apago el modo conducir') });
        expect(phone.reported).toContain('Se apagó solo: microphone');
        // It can be turned on again, clean.
        phone.speechError = null;
        expect(await startDriving('u1')).toBe(true);
        expect(getDrivingState().error).toBeNull();
        await minutes(10);
        expect(isDriving()).toBe(true);
    });

    it('waits out a stretch without coverage, but not for ever', async () => {
        await startDriving('u1');
        phone.serverUp = false;
        await minutes(15);
        expect(isDriving()).toBe(true);
        phone.serverUp = true;
        await minutes(10);
        phone.serverUp = false;
        await minutes(15);
        expect(isDriving()).toBe(true);
        await minutes(7);
        expect(isDriving()).toBe(false);
    });

    it('a car that never answers does not leave it waiting', async () => {
        phone.routeAnswers = false;
        await startDriving('u1');
        await minutes(1);
        void simulateIncoming({ id: 'm', conversationId: 'c', senderName: 'Ana', kind: 'text', text: 'Hola' } as any);
        await minutes(4);
        expect(phone.spoken.join(' ')).toContain('Ana');
        expect(isDriving()).toBe(true);
        expect(getDrivingState().phase).toBe('idle');
    });
});
