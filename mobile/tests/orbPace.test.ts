import { describe, expect, it } from 'vitest';
import { FIRST_PACE, nextPace, ORB_LOOKS, OrbPace, OrbSample } from '../src/design/orbPace';

const run = (start: OrbPace, sample: OrbSample, times: number) => {
    const levels: string[] = [];
    let pace = start;
    for (let i = 0; i < times; i++) { pace = nextPace(pace, sample); levels.push(pace.level); }
    return { pace, levels };
};
const fast: OrbSample = { frames: 120, late: 0, drawMs: 0.4 };
const usual: OrbSample = { frames: 118, late: 2, drawMs: 1.7 };
const slow: OrbSample = { frames: 50, late: 30, drawMs: 9 };

describe('The sphere adapts to each phone', () => {
    it('starts in the middle and gives a fast phone the rich one within seconds', () => {
        expect(FIRST_PACE.level).toBe('normal');
        expect(run(FIRST_PACE, fast, 3).levels).toEqual(['normal', 'normal', 'rich']);
    });

    it('leaves an ordinary phone where it is, however long it runs', () => {
        expect(new Set(run(FIRST_PACE, usual, 500).levels)).toEqual(new Set(['normal']));
    });

    it('gives a slow phone the light one in two looks, and never less', () => {
        expect(run(FIRST_PACE, slow, 5).levels).toEqual(['normal', 'light', 'light', 'light', 'light']);
    });

    it('one stumble, like opening a screen, changes nothing', () => {
        let pace = FIRST_PACE;
        for (let i = 0; i < 20; i++) { pace = nextPace(pace, slow); pace = nextPace(pace, usual); }
        expect(pace.level).toBe('normal');
    });

    it('never goes back and forth: each fall makes it wait longer', () => {
        let pace = FIRST_PACE;
        let changes = 0;
        for (let i = 0; i < 900; i++) {
            const before = pace.level;
            // This phone looks fast until it is given the rich one.
            pace = nextPace(pace, before === 'rich' ? slow : fast);
            if (pace.level !== before) changes++;
        }
        // Half an hour, and only a handful of changes.
        expect(changes).toBeLessThan(14);
        expect(pace.wait).toBeGreaterThan(200);
    });

    it('small spheres alone never prove a phone is fast', () => {
        expect(run(FIRST_PACE, { ...fast, drawMs: null }, 100).pace.level).toBe('normal');
    });

    it('a phone that recovers gets its comets back', () => {
        const tired = run(FIRST_PACE, slow, 2).pace;
        expect(tired.level).toBe('light');
        expect(run(tired, { ...usual, late: 0 }, 29).pace.level).toBe('light');
        expect(run(tired, { ...usual, late: 0 }, 30).pace.level).toBe('normal');
    });

    it('ignores the app being away', () => {
        expect(nextPace(FIRST_PACE, { frames: 2, late: 2, drawMs: null }).bad).toBe(0);
    });

    it('each level costs less than the next', () => {
        const cost = (l: keyof typeof ORB_LOOKS) => (ORB_LOOKS[l].lines * ORB_LOOKS[l].steps) / ORB_LOOKS[l].every.voice;
        expect(cost('light')).toBeLessThan(cost('normal') / 3);
        expect(cost('normal')).toBeLessThan(cost('rich') / 2);
    });
});
