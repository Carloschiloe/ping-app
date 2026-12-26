import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const phone = { scheme: 'dark', listeners: new Set<(event?: unknown) => void>(), set: vi.fn() };
const saved = new Map<string, string>();

vi.mock('react-native', () => ({
    Appearance: {
        getColorScheme: () => phone.scheme,
        setColorScheme: (value: string) => phone.set(value),
        addChangeListener: (listener: () => void) => {
            phone.listeners.add(listener);
            return { remove: () => phone.listeners.delete(listener) };
        },
    },
    AppState: { addEventListener: () => ({ remove: () => undefined }) },
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
    default: {
        getItem: async (key: string) => saved.get(key) ?? null,
        setItem: async (key: string, value: string) => { saved.set(key, value); },
    },
}));

const src = path.join(__dirname, '../src');
const read = (file: string) => fs.readFileSync(path.join(src, file), 'utf8').replace(/\r\n/g, '\n');
const fresh = async () => {
    vi.resetModules();
    const tokens = await import('../src/design/tokens');
    const look = await import('../src/design/lookChoice');
    const mic = await import('../src/utils/micBusy');
    return { tokens, look, mic };
};
const phoneChanges = (scheme: string) => { phone.scheme = scheme; [...phone.listeners].forEach((listener) => listener()); };

// Contrast between two colors, the first one possibly see-through.
type Rgb = [number, number, number];
const parse = (color: string): [...Rgb, number] => {
    if (color.startsWith('#')) return [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)).concat(1) as [...Rgb, number];
    return color.match(/[\d.]+/g)!.map(Number) as [...Rgb, number];
};
const over = (color: string, under: string): string => {
    const [r, g, b, a] = parse(color);
    const base = parse(under);
    return `rgba(${[r, g, b].map((v, i) => v * a + base[i] * (1 - a)).join(',')},1)`;
};
const light = (color: string) => {
    const [r, g, b] = parse(color).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (front: string, back: string) => {
    const [a, b] = [light(over(front, back)), light(back)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
};

beforeEach(() => { phone.scheme = 'dark'; phone.listeners.clear(); phone.set.mockClear(); saved.clear(); });
afterEach(() => { vi.useRealTimers(); });

describe('Claro, Oscuro and Automático', () => {
    it('starts as the phone is, and remembers what the person chose', async () => {
        phone.scheme = 'light';
        const first = await fresh();
        await first.look.loadLook();
        expect(first.look.lookChoice()).toBe('auto');
        expect(first.tokens.currentLook()).toBe('light');
        first.look.chooseLook('dark');
        expect(first.tokens.colors.text).toBe(first.tokens.night.text);

        const second = await fresh();
        await second.look.loadLook();
        expect(second.look.lookChoice()).toBe('dark');
        expect(second.tokens.currentLook()).toBe('dark');
    });

    it('Automático follows the phone; a fixed choice does not', async () => {
        const { tokens, look } = await fresh();
        await look.loadLook();
        phoneChanges('light');
        expect(tokens.currentLook()).toBe('light');
        look.chooseLook('dark');
        phoneChanges('light');
        expect(tokens.currentLook()).toBe('dark');
        expect(phone.set).toHaveBeenLastCalledWith('dark');
    });

    it('never redraws the screens during a call or while writing', async () => {
        const { tokens, look, mic } = await fresh();
        await look.loadLook();
        vi.useFakeTimers();
        mic.setMicBusy('call', true);
        phoneChanges('light');
        expect(tokens.currentLook()).toBe('dark');
        mic.setMicBusy('call', false);
        vi.runAllTimers();
        expect(tokens.currentLook()).toBe('light');

        let writing = true;
        look.setLookBusyCheck(() => writing);
        phoneChanges('dark');
        expect(tokens.currentLook()).toBe('light');
        writing = false;
        look.settleLook();
        expect(tokens.currentLook()).toBe('dark');
    });

    it('repaints the styles already made, in the same objects', async () => {
        const { tokens } = await fresh();
        const base = tokens.themed(() => ({ title: { color: tokens.colors.text } }));
        const made = tokens.themed(() => ({ big: { ...base.title, fontSize: 30 } }));
        tokens.applyLook('light');
        expect(made.big).toEqual({ color: tokens.day.text, fontSize: 30 });
        tokens.applyLook('dark');
        expect(made.big.color).toBe(tokens.night.text);
    });
});

describe('both looks read well', () => {
    // The lightest and darkest spots of the page's light, measured on the picture itself.
    it('every text color stands out on every surface', async () => {
        const { day, night } = await import('../src/design/tokens');
        const { dayGradients, nightGradients } = await import('../src/design/tokens');
        for (const [name, palette, page] of [['day', day, '#93BAFE'], ['day', day, '#FEF4E9'], ['night', night, '#45405D'], ['night', night, '#153B90'], ['night', night, '#091540']] as const) {
            for (const surface of ['bubbleThem', 'glassTint', 'glassTintLight', 'glassFallback', 'surfaceSolid'] as const) {
                const back = over(palette[surface], page);
                for (const ink of ['text', 'textSoft', 'textFaint', 'accentBright', 'danger', 'warning', 'success', 'silver'] as const) {
                    expect(contrast(palette[ink], back), `${name} ${ink} on ${surface}`).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
        for (const ink of ['text', 'textSoft', 'textFaint', 'danger', 'accentBright'] as const) {
            expect(contrast(day[ink], '#93BAFE'), ink).toBeGreaterThanOrEqual(4.5);
        }
        for (const ink of ['text', 'textSoft', 'textFaint', 'danger', 'accentBright'] as const) {
            expect(contrast(night[ink], '#4F475F'), `night ${ink}`).toBeGreaterThanOrEqual(4.5);
        }
        for (const look of [day, night]) for (const fill of [look.dangerFill, look.successFill]) expect(contrast('#FFFFFF', fill), fill).toBeGreaterThanOrEqual(4.5);
        // My bubble lets the page through: white has to read over its lightest corner.
        for (const tone of dayGradients.bubbleMe) expect(contrast(day.onAccent, over(tone, '#FEF4E9')), tone).toBeGreaterThanOrEqual(4.5);
        for (const tone of [...nightGradients.pill, ...dayGradients.pill]) expect(contrast('#FFFFFF', tone), tone).toBeGreaterThanOrEqual(4.5);
        for (const tone of nightGradients.bubbleMe) expect(contrast(night.onAccent, over(tone, '#4F475F')), tone).toBeGreaterThanOrEqual(4.5);
    });
});

describe('no screen is left behind', () => {
    const files: string[] = [];
    const walk = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(file); else if (/\.tsx?$/.test(entry.name)) files.push(file);
    });
    walk(src);

    it('every set of styles that uses the palette is rebuilt with it', () => {
        for (const file of files) {
            const source = fs.readFileSync(file, 'utf8');
            if (source.includes('night as colors')) continue;
            for (const [, body] of source.matchAll(/^(?:export )?const \w+ = StyleSheet\.create\(\{([\s\S]*?)^\}\)/gm)) {
                expect(body, path.basename(file)).not.toMatch(/\b(?:colors|gradients)\.|\.\.\.type\./);
            }
        }
    });

    it('voice, calls, driving, full-screen photos and the way in stay dark', () => {
        for (const file of ['components/agent/LiveVoiceSession.tsx', 'screens/CallScreen.tsx', 'screens/IncomingCallScreen.tsx', 'screens/DrivingScreen.tsx', 'components/shared-content/SharedMediaViewer.tsx', 'components/auth/AuthKit.tsx', 'screens/AuthScreen.tsx', 'screens/WelcomeScreen.tsx']) {
            expect(read(file), file).toContain('night as colors');
        }
        expect(read('components/agent/LiveVoiceSession.tsx')).toContain('<CommitmentCards night');
    });

    it('is the first thing in Ajustes, and keeps the person on the same screen', () => {
        const settings = read('screens/SettingsScreen.tsx');
        expect(settings).toContain('<Section order={0} label="Apariencia">');
        for (const name of ['Claro', 'Oscuro', 'Automático']) expect(settings).toContain(`name: '${name}'`);
        expect(read('navigation/index.tsx')).toContain('initialState={placeKept.current.owner === userId ? placeKept.current.state : undefined}');
    });
});
