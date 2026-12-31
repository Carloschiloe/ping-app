import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { configure, extra, links, cleanups } = vi.hoisted(() => ({
    configure: vi.fn(() => 1),
    extra: { testApp: false },
    links: { initial: 'ping://briefing' as string | null, listener: null as null | ((event: { url: string }) => void) },
    cleanups: [] as Array<() => void>,
}));
vi.mock('react', () => ({ useEffect: (effect: () => void | (() => void)) => { const clean = effect(); if (clean) cleanups.push(clean); } }));
vi.mock('react-native', () => ({ AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra } } }));
vi.mock('expo-linking', () => ({
    getInitialURL: async () => links.initial,
    addEventListener: (_: string, listener: any) => { links.listener = listener; return { remove() { links.listener = null; } }; },
}));
vi.mock('../modules/vorian-alarm', () => ({ configureBriefingAlarm: configure, setVoiceShortcut: vi.fn() }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../src/lib/supabase', () => ({ supabase: {} }));
vi.mock('../src/api/agentSurfaceAdapter', () => ({ publicPingSurface: () => 'x' }));

import { syncBriefingAlarm } from '../src/utils/briefingAlarm';
import { useVoiceLinks } from '../src/hooks/useVoiceLinks';

const daily = { enabled: true, hour: 8, minute: 0, days: [0, 1, 2, 3, 4, 5, 6], firstName: 'Ana' };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const redraw = () => cleanups.splice(0).forEach((clean) => clean());

describe('the morning summary comes from one app, once', () => {
    beforeEach(() => { configure.mockClear(); extra.testApp = false; links.initial = 'ping://briefing'; });
    afterEach(redraw);

    it('only the real Vorian sets the alarm; the test app turns its own off', () => {
        syncBriefingAlarm(daily);
        expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));
        extra.testApp = true;
        syncBriefingAlarm(daily);
        expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    });

    it('a change of look does not follow the opening link again, and the next alarm still opens', async () => {
        const navigate = vi.fn();
        const nav = { isReady: () => true, navigate };
        const linkUsed = { current: false };
        useVoiceLinks(nav, linkUsed);
        await settle();
        expect(navigate).toHaveBeenCalledTimes(1);
        redraw();
        useVoiceLinks(nav, linkUsed);
        await settle();
        expect(navigate).toHaveBeenCalledTimes(1);
        links.listener?.({ url: 'ping://briefing' });
        expect(navigate).toHaveBeenCalledTimes(2);
    });
});
