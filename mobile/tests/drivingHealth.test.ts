import { describe, expect, it } from 'vitest';
import { createDrivingHealth } from '../src/utils/drivingHealth';

const idle = { busy: false, phase: 'idle', change: 1, micTaken: false };
/** How many checks until it gives up, and why. */
function until(health: ReturnType<typeof createDrivingHealth>, now: Partial<typeof idle> = {}, max = 200, each = () => {}) {
    for (let n = 1; n <= max; n += 1) {
        each();
        const why = health.check({ ...idle, ...now });
        if (why) return [why, n];
    }
    return null;
}

describe('driving mode turns itself off when it no longer works', () => {
    it('stays on for hours when all is well', () => {
        expect(until(createDrivingHealth(), {}, 2000)).toBeNull();
    });
    it('gives up on hearing: at once without permission, later when it may pass', () => {
        const after = (code: string) => { const h = createDrivingHealth(); h.hearing(code); return until(h); };
        expect(after('not-allowed')).toEqual(['microphone', 2]);
        expect(after('client')).toEqual(['hearing', 20]);
        expect(after('network')).toEqual(['hearing', 80]);
        expect(after('audio-capture')).toEqual(['hearing', 80]);
    });
    it('starts again from zero when it hears, and does not count a call', () => {
        const h = createDrivingHealth();
        h.hearing('client');
        expect(until(h, {}, 19)).toBeNull();
        h.hearing(null);
        h.hearing('client');
        expect(until(h, {}, 19)).toBeNull();
        expect(until(h, { micTaken: true }, 500)).toBeNull();
    });
    it('gives up on a conversation that does not move, not on a call or a long audio', () => {
        expect(until(createDrivingHealth(), { busy: true, phase: 'thinking' })).toEqual(['stuck', 13]);
        expect(until(createDrivingHealth(), { busy: true, phase: 'playing' }, 27)).toBeNull();
        expect(until(createDrivingHealth(), { busy: true, phase: 'calling' }, 1000)).toBeNull();
        const h = createDrivingHealth();
        for (let change = 0; change < 300; change += 1) expect(h.check({ ...idle, busy: true, phase: 'speaking', change })).toBeNull();
    });
    it('gives up after 20 minutes without the server, never in the middle of a conversation', () => {
        const h = createDrivingHealth();
        expect(until(h, {}, 200, () => h.server(false))).toEqual(['offline', 80]);
        expect(h.check({ ...idle, busy: true })).toBeNull();
        h.server(true);
        expect(until(h, {}, 100)).toBeNull();
    });
});
