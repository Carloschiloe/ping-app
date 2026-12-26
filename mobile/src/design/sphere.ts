// The drawing of Vorian's sphere, frame by frame. Everything here is plain
// arithmetic that ends in a few SVG paths, so the whole sphere stays a handful
// of views no matter how many threads it has.

// How the threads lean, so the sphere looks turned towards the person.
const LEAN = 0.38;

const round = (n: number) => {
    'worklet';
    return Math.round(n * 10) / 10;
};

// The threads of light: fine lines from side to side that sway like cloth. They
// come in three groups, so each group can shine at its own moment.
export function silkThreads(center: number, radius: number, turn: number, clock: number, wave: number, lines: number, steps: number): string[] {
    'worklet';
    const groups = ['', '', ''];
    const cos = Math.cos(LEAN), sin = Math.sin(LEAN);
    for (let j = 1; j < lines; j++) {
        const u = -1 + (2 * j) / lines;
        const sway = (0.1 + wave * 2) * Math.cos(u * 1.4 + clock * 0.5);
        let line = '';
        for (let i = 0; i <= steps; i++) {
            const x = -1 + (2 * i) / steps;
            const edge = Math.sqrt(1 - x * x);
            const y = Math.max(-edge, Math.min(edge, edge * (u + sway * Math.sin(x * 3.2 + turn * 3 + u * 2.4))));
            line += `${i ? 'L' : 'M'}${round(center + radius * (x * cos + y * sin))} ${round(center + radius * (y * cos - x * sin))}`;
        }
        groups[j % 3] += line;
    }
    return groups;
}

// Six comets, each on its own tilted orbit.
export const ORBITS = [
    { lean: -0.42, flat: 0.34, pace: 1.7, start: 0.6, reach: 1.24 },
    { lean: 0.62, flat: 0.4, pace: -1.25, start: 3.4, reach: 1.3 },
    { lean: 1.35, flat: 0.3, pace: 1.45, start: 2.1, reach: 1.2 },
    { lean: -1.1, flat: 0.44, pace: -1.6, start: 5.2, reach: 1.32 },
    { lean: 0.12, flat: 0.26, pace: 1.1, start: 4.3, reach: 1.34 },
    { lean: 2.2, flat: 0.38, pace: -1.35, start: 1.3, reach: 1.27 },
];

export type CometSide = { tail: string; near: string; heads: string };

const TRAIL = 14;

// All the comets at once, apart those passing behind the sphere: their tails,
// the brighter stretch next to each head, and the heads, which are strokes with
// no length and round ends.
export function comets(center: number, radius: number, turn: number): { front: CometSide; back: CometSide } {
    'worklet';
    const front = { tail: '', near: '', heads: '' };
    const back = { tail: '', near: '', heads: '' };
    for (const o of ORBITS) {
        const now = o.start + turn * o.pace * 1.6;
        const cos = Math.cos(o.lean), sin = Math.sin(o.lean), r = radius * o.reach;
        const way = o.pace > 0 ? 1 : -1;
        let from = '';
        for (let i = TRAIL; i >= 0; i--) {
            const a = now - way * i * 0.08;
            const ox = Math.cos(a) * r, oy = Math.sin(a) * r * o.flat;
            const at = `${round(center + ox * cos - oy * sin)} ${round(center + ox * sin + oy * cos)}`;
            const side = Math.sin(a) > 0 ? front : back;
            if (from) {
                side.tail += `M${from}L${at}`;
                if (i < 5) side.near += `M${from}L${at}`;
            }
            if (i === 0) side.heads += `M${at}h0.01`;
            from = at;
        }
    }
    // An empty path is not valid on every phone.
    for (const side of [front, back]) {
        side.tail = side.tail || 'M0 0';
        side.near = side.near || 'M0 0';
        side.heads = side.heads || 'M0 0';
    }
    return { front, back };
}

// The soft lights travelling inside, each a circle that fades into nothing.
export const LIGHTS = [
    { away: 0.55, size: 0.9, start: 0, pace: 1 },
    { away: 0.5, size: 0.8, start: 2.1, pace: -1.3 },
    { away: 0.45, size: 0.75, start: 4.2, pace: 0.8 },
    { away: 0.6, size: 0.7, start: 5.4, pace: 1.6 },
];

export function lightAt(index: number, center: number, radius: number, turn: number) {
    'worklet';
    const l = LIGHTS[index];
    const t = turn * l.pace * 1.5 + l.start;
    return { cx: center + Math.cos(t) * radius * l.away, cy: center + Math.sin(t * 0.9 + 1) * radius * l.away };
}
