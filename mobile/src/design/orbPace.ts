// How much detail Vorian's sphere can afford on this phone, decided by how the
// phone is doing right now and not by its brand. Everyone starts in the middle;
// a phone that falls behind gets a simpler sphere at once, and one with plenty
// to spare gets a richer one.

export type OrbLevel = 'light' | 'normal' | 'rich';

const ORDER: OrbLevel[] = ['light', 'normal', 'rich'];

// What each level draws. `every`: milliseconds between drawings of a big sphere
// with a voice, of a big one at rest, and of a small one at rest.
export const ORB_LOOKS: Record<OrbLevel, { lines: number; steps: number; comets: boolean; halo: boolean; every: { voice: number; rest: number; small: number } }> = {
    light: { lines: 12, steps: 16, comets: false, halo: false, every: { voice: 96, rest: 160, small: 400 } },
    normal: { lines: 22, steps: 16, comets: true, halo: false, every: { voice: 48, rest: 80, small: 200 } },
    rich: { lines: 26, steps: 24, comets: true, halo: true, every: { voice: 32, rest: 48, small: 100 } },
};

// One look at the phone: how many frames went by, how many came late, and how
// long one drawing of a big sphere took (null when none was drawn).
export type OrbSample = { frames: number; late: number; drawMs: number | null };

export type OrbPace = { level: OrbLevel; bad: number; good: number; wait: number };

export const SAMPLE_MS = 2000;
// A frame that takes this long left the phone no time to notice a tap.
export const LATE_MS = 30;
const BAD_SHARE = 0.2;
const GOOD_SHARE = 0.03;
// Opening a screen makes any phone stumble once: only twice in a row counts.
const BAD_IN_A_ROW = 2;
// Three calm looks before giving more; after stumbling, much longer, and longer
// every time, so the sphere never goes back and forth.
const GOOD_IN_A_ROW = 3;
const WAIT_AFTER_STUMBLE = 30;
const LONGEST_WAIT = 480;
// The rich sphere costs about three times the normal one, so the phone must
// draw the normal one in a blink before it is even tried. (An ordinary phone
// of 2026 takes 1.7 ms.)
export const RICH_DRAW_MS = 0.8;

export const FIRST_PACE: OrbPace = { level: 'normal', bad: 0, good: 0, wait: GOOD_IN_A_ROW };

export function nextPace(pace: OrbPace, sample: OrbSample): OrbPace {
    // Too few frames to say anything: the app was in the background.
    if (sample.frames < 10) return { ...pace, bad: 0 };
    const share = sample.late / sample.frames;
    const at = ORDER.indexOf(pace.level);

    if (share > BAD_SHARE) {
        const bad = pace.bad + 1;
        if (bad < BAD_IN_A_ROW || at === 0) return { ...pace, bad, good: 0 };
        const wait = pace.wait < WAIT_AFTER_STUMBLE ? WAIT_AFTER_STUMBLE : Math.min(LONGEST_WAIT, pace.wait * 2);
        return { level: ORDER[at - 1], bad: 0, good: 0, wait };
    }
    if (share > GOOD_SHARE) return { ...pace, bad: 0, good: 0 };
    if (at === ORDER.length - 1) return { ...pace, bad: 0 };

    // The richest needs proof of speed, which only a big sphere can give.
    if (pace.level === 'normal' && (sample.drawMs === null || sample.drawMs > RICH_DRAW_MS)) return { ...pace, bad: 0, good: 0 };
    const good = pace.good + 1;
    if (good < pace.wait) return { ...pace, bad: 0, good };
    return { ...pace, level: ORDER[at + 1], bad: 0, good: 0 };
}

// All the spheres share one pace: what one learns serves the rest.
let pace = FIRST_PACE;
const listeners = new Set<() => void>();

export const orbLevel = () => pace.level;

export function onOrbLevel(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function reportOrbSample(frames: number, late: number, drawMs: number | null): void {
    const before = pace.level;
    pace = nextPace(pace, { frames, late, drawMs });
    if (pace.level !== before) listeners.forEach((listener) => listener());
}
