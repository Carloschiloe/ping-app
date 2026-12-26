import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { LIGHT_STEP, lightShift } from '../src/utils/bubbleSky';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf-8');

describe('A screen at rest leaves the phone at rest', () => {
    it('nothing in the composer moves for ever', () => {
        expect(read('components/ChatInput.tsx')).not.toMatch(/withRepeat|Animated\.loop|useFrameCallback/);
    });

    it('the pin of a shared place beats a few times and stops', () => {
        expect(read('components/LocationArt.tsx')).toContain('{ iterations: 3 }');
    });

    it('a sphere without a voice settles, and wakes when the app comes back', () => {
        const orb = read('design/PingOrb.tsx');
        expect(orb).toContain("useSettled(!asked && state === 'idle', ease)");
        expect(orb).toContain('const still = asked || settled;');
        expect(orb).toContain("AppState.addEventListener('change'");
    });

    it('a bubble looks for its place only when the chat changes, not on every frame', () => {
        const light = read('components/chat/BubbleLight.tsx');
        const style = light.slice(light.indexOf('useAnimatedStyle(() =>'));
        expect(style).not.toContain('measure(');
    });

    it('the light follows the bubble as the chat scrolls', () => {
        expect(lightShift(320, 0, 800)).toBe(-320);
        expect(lightShift(320, 160, 800)).toBe(-480);
        expect(Math.abs(lightShift(323, 0, 800) + 323)).toBeLessThanOrEqual(LIGHT_STEP / 2);
    });

    it('out of sight it stays put, and before knowing its place it takes the middle', () => {
        expect(lightShift(-900, 0, 800)).toBe(lightShift(-2000, 100, 800));
        expect(lightShift(1500, 0, 800)).toBe(lightShift(3000, 0, 800));
        expect(lightShift(null, 50, 800)).toBe(-400);
        expect(lightShift(NaN, 0, 800)).toBe(-400);
    });
});
