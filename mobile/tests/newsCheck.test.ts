import { describe, expect, it } from 'vitest';
import { createNewsCheck } from '../src/utils/newsCheck';

function setup(marks: (string | null | Error)[]) {
    let i = 0;
    const check = createNewsCheck(async () => {
        const mark = marks[Math.min(i++, marks.length - 1)];
        if (mark instanceof Error) throw mark;
        return mark;
    });
    return async (loaded = true) => { const { look, done } = await check.worthLooking(); done(loaded); return look; };
}
const run = async (tick: (loaded?: boolean) => Promise<boolean>, times: number) => {
    const out: boolean[] = [];
    for (let i = 0; i < times; i += 1) out.push(await tick());
    return out;
};

describe('checking for new messages while driving', () => {
    it('reads the list twice for each change and then stays quiet', async () => {
        expect(await run(setup(['a', 'a', 'a', 'a', 'b', 'b', 'b']), 7)).toEqual([true, true, false, false, true, true, false]);
    });
    it('always reads the list when the mark cannot be read', async () => {
        expect(await run(setup([new Error('404')]), 4)).toEqual([true, true, true, true]);
        expect(await run(setup([null]), 3)).toEqual([true, true, true]);
    });
    it('does not count a list that failed to load', async () => {
        const tick = setup(['a']);
        expect(await tick(false)).toBe(true);
        expect(await tick(true)).toBe(true);
        expect(await tick(true)).toBe(true);
        expect(await tick(true)).toBe(false);
    });
    it('still reads the whole list every few minutes', async () => {
        const looks = await run(setup(['a']), 42);
        expect(looks.filter(Boolean)).toHaveLength(4);
        expect(looks.lastIndexOf(true)).toBeGreaterThan(20);
    });
});
