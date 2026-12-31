import type { ClockHandle } from './drivingClock';
import { afterWake } from './wakeWord';

// Driving mode, between messages: waits to be called by name. "Hola Vorian,
// dile a Ana que voy atrasado" can be said in one go: once the name is heard,
// it lets the person finish and hands over the words that came after it.

export type Recognizer = {
    start(options: any): void;
    abort(): void;
    addListener(event: any, listener: (event: any) => void): { remove(): void };
};
type Clock = { later(run: () => void, ms: number): ClockHandle; cancel(handle: ClockHandle | null | undefined): void };

/** Time for the last user of the microphone to let it go. */
const OPEN_AFTER_MS = 600;
/** Once called, how long a silence means the person finished. */
const QUIET_MS = 1500;
/** The phone itself already gave the phrase as finished: no need to wait that long. */
const QUIET_AFTER_FINAL_MS = 600;
/** With a radio on there may never be a silence. */
const MAX_REQUEST_MS = 20_000;
/** A session can die without saying so: a fresh one is opened now and then. */
const RENEW_MS = 4 * 60_000;
const LONGEST_PAUSE_MS = 15_000;

export function createNameListener(input: {
    recognizer: Recognizer;
    clock: Clock;
    /** False while someone else (a call) has the microphone. */
    free(): boolean;
    hints: string[];
    onCalled(request: string, byName: boolean): void;
    /** A request so clear that it counts without the name, or null. */
    clearRequest?(words: string): string | null;
    /** What it is hearing, to show it on the screen. */
    onHearing?(words: string): void;
    /** It keeps failing and why, or it hears again (null). */
    onProblem?(code: string | null): void;
}) {
    const { recognizer, clock } = input;
    let wanted = false;
    let open = false;
    let openedAt = 0;
    let failures = 0;
    /** Some phones close the long listening at once: then short ones, one after another. */
    let long = true;
    let lastCode = '';
    let troubled = false;
    let said = '';
    let partial = '';
    let called = false;
    let subscriptions: { remove(): void }[] = [];
    let openTimer: ClockHandle | null = null;
    let quietTimer: ClockHandle | null = null;
    let limitTimer: ClockHandle | null = null;
    let renewTimer: ClockHandle | null = null;
    let steadyTimer: ClockHandle | null = null;

    const current = () => `${said} ${partial}`.trim();
    const asked = () => afterWake(current()) ?? input.clearRequest?.(current()) ?? null;

    function close(): void {
        for (const timer of [openTimer, quietTimer, limitTimer, renewTimer, steadyTimer]) clock.cancel(timer);
        openTimer = quietTimer = limitTimer = renewTimer = steadyTimer = null;
        subscriptions.forEach((s) => s.remove());
        subscriptions = [];
        said = '';
        partial = '';
        called = false;
        if (!open) return;
        open = false;
        try { recognizer.abort(); } catch { /* already stopped */ }
    }

    function worksAgain(): void {
        if (troubled) { troubled = false; input.onProblem?.(null); }
    }

    function openIn(ms: number): void {
        close();
        if (wanted) openTimer = clock.later(() => { openTimer = null; listen(); }, ms);
    }

    /** The person finished: hand over what they asked, if it was really the name. */
    function settle(): void {
        const request = asked();
        const byName = afterWake(current()) !== null;
        if (request === null) { called = false; clock.cancel(limitTimer); limitTimer = null; return; }
        wanted = false;
        close();
        input.onCalled(request, byName);
    }

    function heard(event: any): void {
        const text = String(event?.results?.[0]?.transcript ?? '').trim();
        const before = current();
        if (event?.isFinal) {
            if (text) said = `${said} ${text}`.trim();
            partial = '';
        } else if (text) partial = text;
        if (current()) {
            failures = 0;
            worksAgain();
            input.onHearing?.(current());
        }
        const request = asked();
        if (request === null) {
            // Nobody called: only the last words matter ("hola" … "Vorian").
            if (event?.isFinal && !called) said = said.split(/\s+/).slice(-2).join(' ');
            return;
        }
        if (!called) {
            called = true;
            limitTimer = clock.later(settle, MAX_REQUEST_MS);
        }
        // Only the name so far: the request may be about to come.
        const finished = Boolean(event?.isFinal && request);
        if (current() !== before || finished || !quietTimer) {
            clock.cancel(quietTimer);
            quietTimer = clock.later(settle, finished ? QUIET_AFTER_FINAL_MS : QUIET_MS);
        }
    }

    function ended(): void {
        if (!open) return;
        open = false;
        if (called && asked() !== null) { settle(); return; }
        // Closing right away again and again: wait longer each time.
        // Hearing nobody is not a failure.
        const silence = lastCode === 'no-speech' || lastCode === 'speech-timeout';
        failures = !silence && Date.now() - openedAt < 5000 ? failures + 1 : 0;
        if (failures === 0) worksAgain();
        if (failures === 2 && long) { long = false; openIn(300); return; }
        if (failures >= 4 && !troubled) { troubled = true; input.onProblem?.(lastCode || 'closed'); }
        openIn(failures === 0 ? 300 : Math.min(1000 * 2 ** (failures - 1), LONGEST_PAUSE_MS));
    }

    function listen(): void {
        if (!wanted || open) return;
        if (!input.free()) { openIn(3000); return; }
        open = true;
        openedAt = Date.now();
        lastCode = '';
        subscriptions = [
            recognizer.addListener('result', heard),
            recognizer.addListener('end', ended),
            recognizer.addListener('error', (event) => { lastCode = String(event?.error ?? ''); ended(); }),
        ];
        renewTimer = clock.later(renew, RENEW_MS);
        // Still open after a while: it listens, even if nobody talks.
        if (troubled) steadyTimer = clock.later(worksAgain, 6000);
        try {
            recognizer.start({
                lang: 'es-CL',
                interimResults: true,
                // One long session: no beep each time it opens (Android 13 and later).
                continuous: long,
                addsPunctuation: true,
                androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'free_form' },
                contextualStrings: input.hints,
            });
        } catch {
            ended();
        }
    }

    function renew(): void {
        renewTimer = null;
        if (called) renewTimer = clock.later(renew, MAX_REQUEST_MS);
        else openIn(300);
    }

    return {
        start(): void { if (wanted) return; wanted = true; long = true; openIn(OPEN_AFTER_MS); },
        stop(): void { wanted = false; failures = 0; close(); },
        /** A new drive: earlier trouble does not count. */
        forget(): void { troubled = false; },
        /** Called by name and still talking. */
        inRequest: () => called,
        /** Someone took or gave back the microphone. */
        micChanged(): void { if (wanted && !input.free() && open) openIn(3000); },
    };
}
