// Driving mode must not stay on, useless and using the battery, when it no
// longer works. This decides when to give up. It counts checks, not minutes on
// the clock: a phone that slept for a while has not been failing meanwhile.

export type DrivingTrouble = 'microphone' | 'hearing' | 'stuck' | 'offline';

/** One check every 15 seconds. */
const MINUTE = 4;
/** Android refused the microphone: waiting does not help. */
const REFUSED = ['not-allowed', 'service-not-allowed'];
/** A road without coverage or a normal phone call end by themselves. */
const PASSING = ['network', 'audio-capture', 'busy', 'interrupted'];

export function createDrivingHealth() {
    let code: string | null = null;
    let deaf = 0;
    let unreached = 0;
    let stuck = 0;
    let lastChange = -1;

    return {
        /** What keeps the phone from listening, or null when it listens again. */
        hearing(problem: string | null): void { code = problem; if (!problem) deaf = 0; },
        /** Whether the server answered. */
        server(answered: boolean): void { unreached = answered ? 0 : unreached + 1; },
        /** Called at each check. `change` is a number that moves with every step of a conversation. */
        check(now: { busy: boolean; phase: string; change: number; micTaken: boolean }): DrivingTrouble | null {
            const moving = now.phase === 'calling' || !now.busy || now.change !== lastChange;
            lastChange = now.change;
            stuck = moving ? 0 : stuck + 1;
            // The longest audio lasts 6 minutes; any other step, under a minute.
            if (stuck >= (now.phase === 'playing' ? 7 : 3) * MINUTE) return 'stuck';
            if (now.busy) return null;
            if (code && !now.micTaken) {
                deaf += 1;
                if (REFUSED.includes(code)) { if (deaf >= 2) return 'microphone'; }
                else if (deaf >= (PASSING.includes(code) ? 20 : 5) * MINUTE) return 'hearing';
            }
            return unreached >= 20 * MINUTE ? 'offline' : null;
        },
        reset(): void { code = null; deaf = unreached = stuck = 0; lastChange = -1; },
    };
}

export const TROUBLE_LINE: Record<DrivingTrouble, string> = {
    microphone: 'El teléfono no me deja usar el micrófono. Apago el modo conducir.',
    hearing: 'Hace rato que no logro escucharte. Apago el modo conducir.',
    stuck: 'Algo falló. Apago el modo conducir.',
    offline: 'Llevo mucho rato sin conexión. Apago el modo conducir.',
};
