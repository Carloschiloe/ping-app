import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
    default: { getItem: async () => null, setItem: async () => undefined },
}));

import { afterWake } from '../src/utils/wakeWord';
import { expectsAnswer, readDictation } from '../src/utils/drivingScript';
import { clearRequest } from '../src/utils/drivingSend';
import { createNameListener } from '../src/utils/nameListener';
import { isMicBusyBesides, onMicBusyChange, setMicBusy } from '../src/utils/micBusy';

describe('driving mode: calling Vorian by name', () => {
    it.each([
        ['Hola Vorian, dile a Ana que voy atrasado', 'dile a Ana que voy atrasado'],
        ['oye Borean mándale un mensaje a Emi', 'mándale un mensaje a Emi'],
        ['Vorian, ¿qué tengo hoy?', '¿qué tengo hoy?'],
        ['ya pero hola Vorian dile a Ana que sí', 'dile a Ana que sí'],
        ['Hola Vorian. Hola Vorian, llama a Emi', 'llama a Emi'],
        ['holavorian avisa que llego a las 5', 'avisa que llego a las 5'],
        ['Hola Vorian', ''], ['Borean', ''],
        ['Hey Vorian, escribe a Emi', 'escribe a Emi'], ['ey borian dile a Emi que ya', 'dile a Emi que ya'],
        ['Aló, Vorian', ''], ['buenas Vorian', ''],
        ['vamos a la casa Vorian dile a Emi que ya voy', 'dile a Emi que ya voy'],
    ])('"%s"', (heard, request) => expect(afterWake(heard)).toBe(request));

    it.each(['', 'hola', 'le dije a Vorian que viniera', 'la app de Vorian es buena', 'se llama Vorian', 'Florian llega mañana', 'qué linda la luna', 'hola lunes'])('"%s" is not a call', (heard) => {
        expect(afterWake(heard)).toBeNull();
    });
});

describe('driving mode: words that are the message', () => {
    it('does not drop a message that says "más tarde"', () => {
        for (const said of ['Que llego más tarde', 'dile a Ana que llego más tarde', 'nos vemos luego', 'no puedo ahora, te llamo después']) {
            expect(readDictation(said)).toEqual({ kind: 'other', text: said });
        }
    });
    it('still leaves it for later, ends the mode and hears a no', () => {
        for (const said of ['Después', 'más tarde', 'déjalo para después', 'ahora no', 'mejor después, gracias']) expect(readDictation(said).kind).toBe('later');
        expect(readDictation('termina el modo conducir').kind).toBe('stop_mode');
        expect(readDictation('no').kind).toBe('no');
    });
    it('knows "dime qué…" waits for an answer', () => {
        expect(expectsAnswer('Dime qué quieres que le diga a Ana.', false)).toBe(true);
        expect(expectsAnswer('Listo, le envié a Ana: «dime cuando llegues».', false)).toBe(false);
    });
});

describe('driving mode: listening between messages', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    const contacts = [{ conversationId: 'a', name: 'alejandra' }, { conversationId: 'e', name: 'Emi' }];
    function setup(free = () => true) {
        const handlers = new Map<string, Set<(event: any) => void>>();
        const recognizer = {
            start: vi.fn(), abort: vi.fn(),
            addListener: (name: string, run: (event: any) => void) => {
                if (!handlers.has(name)) handlers.set(name, new Set());
                handlers.get(name)!.add(run);
                return { remove: () => { handlers.get(name)!.delete(run); } };
            },
        };
        const timers = new Map<string, any>();
        let n = 0;
        const clock = {
            later: (run: () => void, ms: number) => { const id = String(++n); timers.set(id, setTimeout(run, ms)); return { id }; },
            cancel: (h: any) => { if (h) clearTimeout(timers.get(h.id)); },
        };
        const onCalled = vi.fn();
        const onHearing = vi.fn();
        const onProblem = vi.fn();
        const listener = createNameListener({ recognizer, clock, free, hints: [], onCalled, onHearing, onProblem, clearRequest: (words) => clearRequest(words, contacts, false) });
        const emit = (name: string, event: any = {}) => [...(handlers.get(name) ?? [])].forEach((run) => run(event));
        const say = (transcript: string, isFinal = false) => emit('result', { isFinal, results: [{ transcript }] });
        return { recognizer, onCalled, onHearing, onProblem, listener, emit, say };
    }

    it('hands over the whole request once the person stops talking', () => {
        const t = setup();
        t.listener.start();
        vi.advanceTimersByTime(700);
        t.say('hola Vorian'); vi.advanceTimersByTime(1000);
        expect(t.listener.inRequest()).toBe(true);
        t.say('hola Vorian dile a Ana'); vi.advanceTimersByTime(1000);
        t.say('Hola Vorian, dile a Ana que voy', true); vi.advanceTimersByTime(1600);
        expect(t.onCalled).toHaveBeenCalledTimes(1);
        expect(t.onCalled).toHaveBeenCalledWith('dile a Ana que voy', true);
        expect(t.recognizer.abort).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(600_000);
        expect(t.recognizer.start).toHaveBeenCalledTimes(1);
    });

    it('answers sooner when the phone already gave the request as finished', () => {
        const t = setup();
        t.listener.start(); vi.advanceTimersByTime(700);
        t.say('Vorian llama a Alejandra'); t.say('Vorian, llama a Alejandra', true); vi.advanceTimersByTime(650);
        expect(t.onCalled).toHaveBeenCalledWith('llama a Alejandra', true);
        const only = setup();
        only.listener.start(); vi.advanceTimersByTime(700);
        only.say('Vorian', true); vi.advanceTimersByTime(1000);
        expect(only.onCalled).not.toHaveBeenCalled();
        only.say('dile a Ana que voy', true); vi.advanceTimersByTime(650);
        expect(only.onCalled).toHaveBeenCalledWith('dile a Ana que voy', true);
    });

    it('takes "llama a Alejandra" without the name, or with it misheard, among other talk', () => {
        for (const heard of ['llama a Alejandra', 'Fabián llama a Alejandra por favor', 'a dormir mi amor mañana voy a descansar llama a Alejandra']) {
            const t = setup();
            t.listener.start(); vi.advanceTimersByTime(700);
            t.say(heard); vi.advanceTimersByTime(1600);
            expect(t.onCalled).toHaveBeenCalledTimes(1);
            expect(t.onCalled.mock.calls[0][0]).toMatch(/^llama a Alejandra/);
            expect(t.onCalled.mock.calls[0][1]).toBe(false);
        }
    });

    it('does not take talk about calls as an order', () => {
        for (const said of ['ella me llama a Emi', 'voy a llamar a Alejandra', 'llama a Pedro', 'llama a Alejandra mañana a las 5', 'no llama a Alejandra', 'dile a Emi que ya voy']) {
            expect(clearRequest(said, contacts, false)).toBeNull();
        }
        expect(clearRequest('ya dile a Emi que ya voy', contacts, true)).toBe('dile a Emi que ya voy');
        expect(clearRequest('haz una videollamada a Alejandra', contacts, false)).toBe('haz una videollamada a Alejandra');
    });

    it('hears the name split in two pieces and ignores other talk', () => {
        const t = setup();
        t.listener.start(); vi.advanceTimersByTime(700);
        t.say('vamos a almorzar a la casa', true); vi.advanceTimersByTime(5000);
        expect(t.onCalled).not.toHaveBeenCalled();
        t.say('hola', true); t.say('Vorian', true); vi.advanceTimersByTime(1600);
        expect(t.onCalled).toHaveBeenCalledWith('', true);
    });

    it('a guess of the name that is corrected does not count', () => {
        const t = setup();
        t.listener.start(); vi.advanceTimersByTime(700);
        t.say('hola florian'); vi.advanceTimersByTime(500);
        t.say('hola flor y ana', true); vi.advanceTimersByTime(3000);
        expect(t.onCalled).not.toHaveBeenCalled();
        expect(t.listener.inRequest()).toBe(false);
    });

    it('with the radio on it does not wait forever', () => {
        const t = setup();
        t.listener.start(); vi.advanceTimersByTime(700);
        let words = 'hola Vorian';
        for (let i = 0; i < 25; i += 1) { words += ` a${i}`; t.say(words); vi.advanceTimersByTime(1000); }
        expect(t.onCalled).toHaveBeenCalledTimes(1);
    });

    it('opens again when the phone closes it, slower each time it fails', () => {
        const t = setup();
        t.listener.start(); vi.advanceTimersByTime(700);
        vi.advanceTimersByTime(10_000); t.emit('end'); vi.advanceTimersByTime(400);
        expect(t.recognizer.start).toHaveBeenCalledTimes(2);
        // Closing as soon as it opens: ten minutes of that are a few dozen tries, not thousands.
        t.recognizer.start.mockClear();
        t.recognizer.start.mockImplementation(() => { setTimeout(() => t.emit('error'), 50); });
        t.emit('error'); vi.advanceTimersByTime(600_000);
        expect(t.recognizer.start.mock.calls.length).toBeGreaterThan(30);
        expect(t.recognizer.start.mock.calls.length).toBeLessThan(60);
    });

    it('when the long listening closes at once, it uses short ones, and says so only if those fail too', () => {
        const t = setup();
        t.recognizer.start.mockImplementation((options: any) => { if (options.continuous) setTimeout(() => t.emit('error', { error: 'client' }), 50); });
        t.listener.start(); vi.advanceTimersByTime(5000);
        expect(t.recognizer.start.mock.lastCall?.[0].continuous).toBe(false);
        expect(t.onProblem).not.toHaveBeenCalled();
        t.say('oye Vorian, dile a Emi que ya voy', true); vi.advanceTimersByTime(1600);
        expect(t.onHearing).toHaveBeenCalledWith('oye Vorian, dile a Emi que ya voy');
        expect(t.onCalled).toHaveBeenCalledWith('dile a Emi que ya voy', true);

        const broken = setup();
        broken.recognizer.start.mockImplementation(() => { setTimeout(() => broken.emit('error', { error: 'network' }), 50); });
        broken.listener.start(); vi.advanceTimersByTime(60_000);
        expect(broken.onProblem).toHaveBeenCalledTimes(1);
        expect(broken.onProblem).toHaveBeenCalledWith('network');
    });

    it('says that it hears again, even if nobody talks', () => {
        const t = setup();
        let broken = true;
        t.recognizer.start.mockImplementation(() => { if (broken) setTimeout(() => t.emit('error', { error: 'network' }), 50); });
        t.listener.start(); vi.advanceTimersByTime(60_000);
        expect(t.onProblem).toHaveBeenLastCalledWith('network');
        // Stopping for a message and going back does not hide the trouble.
        t.listener.stop(); t.listener.start(); vi.advanceTimersByTime(5000);
        expect(t.onProblem).toHaveBeenCalledTimes(1);
        broken = false;
        vi.advanceTimersByTime(30_000);
        expect(t.onProblem).toHaveBeenCalledTimes(2);
        expect(t.onProblem).toHaveBeenLastCalledWith(null);
    });

    it('a quiet car is not a failure', () => {
        const t = setup();
        t.recognizer.start.mockImplementation(() => { setTimeout(() => t.emit('error', { error: 'no-speech' }), 3000); });
        t.listener.start(); vi.advanceTimersByTime(120_000);
        expect(t.onProblem).not.toHaveBeenCalled();
        expect(t.recognizer.start.mock.calls.length).toBeGreaterThan(30);
    });

    it('stops at once, and steps aside during a call', () => {
        let free = true;
        const t = setup(() => free);
        t.listener.start(); vi.advanceTimersByTime(700);
        free = false; t.listener.micChanged();
        expect(t.recognizer.abort).toHaveBeenCalledTimes(1);
        vi.advanceTimersByTime(20_000);
        expect(t.recognizer.start).toHaveBeenCalledTimes(1);
        free = true; vi.advanceTimersByTime(4000);
        expect(t.recognizer.start).toHaveBeenCalledTimes(2);
        t.listener.stop(); t.say('hola Vorian'); vi.advanceTimersByTime(60_000);
        expect(t.onCalled).not.toHaveBeenCalled();
        expect(t.recognizer.start).toHaveBeenCalledTimes(2);
    });

    it('knows when a call takes the microphone while driving', () => {
        const told = vi.fn();
        const off = onMicBusyChange(told);
        setMicBusy('driving', true);
        expect(isMicBusyBesides('driving')).toBe(false);
        setMicBusy('call', true);
        expect(told).toHaveBeenCalledTimes(2);
        expect(isMicBusyBesides('driving')).toBe(true);
        setMicBusy('call', false); setMicBusy('driving', false); off();
    });
});

describe('Improvements arrive without closing the app', () => {
    it('are looked for on opening and on coming back, and never put on in the middle of a drive or a call', () => {
        const notice = fs.readFileSync(path.join(__dirname, '../src/components/UpdateNotice.tsx'), 'utf8');
        expect(notice).toContain("state === 'active') void look()");
        expect(notice).toContain('if (!ready || micBusy) return null;');
        expect(fs.readFileSync(path.join(__dirname, '../App.tsx'), 'utf8')).toContain('<UpdateNotice />');
    });
});
