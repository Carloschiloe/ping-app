import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { configure, extra, links, cleanups, app, dismiss } = vi.hoisted(() => ({
    configure: vi.fn(() => 1),
    extra: { testApp: false },
    links: { initial: 'ping://briefing' as string | null, listener: null as null | ((event: { url: string }) => void) },
    cleanups: [] as Array<() => void>,
    app: { currentState: 'active', change: null as null | ((state: string) => void) },
    dismiss: vi.fn(),
}));
vi.mock('react', () => ({ useEffect: (effect: () => void | (() => void)) => { const clean = effect(); if (clean) cleanups.push(clean); } }));
vi.mock('react-native', () => ({ AppState: { get currentState() { return app.currentState; }, addEventListener: (_: string, listener: any) => { app.change = listener; return { remove() {} }; } } }));
vi.mock('expo-constants', () => ({ default: { expoConfig: { extra } } }));
vi.mock('expo-linking', () => ({
    getInitialURL: async () => links.initial,
    addEventListener: (_: string, listener: any) => { links.listener = listener; return { remove() { links.listener = null; } }; },
}));
vi.mock('../modules/vorian-alarm', () => ({ configureBriefingAlarm: configure, setVoiceShortcut: vi.fn(), dismissBriefingAlarm: dismiss }));
vi.mock('../src/context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('../src/lib/supabase', () => ({ supabase: {} }));
vi.mock('../src/api/agentSurfaceAdapter', () => ({ publicPingSurface: () => 'x' }));

import { syncBriefingAlarm } from '../src/utils/briefingAlarm';
import { useVoiceLinks } from '../src/hooks/useVoiceLinks';

const daily = { enabled: true, hour: 8, minute: 0, days: [0, 1, 2, 3, 4, 5, 6], firstName: 'Ana' };
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const redraw = () => cleanups.splice(0).forEach((clean) => clean());

describe('the morning summary comes from one app, once', () => {
    beforeEach(() => { app.currentState = 'active'; dismiss.mockClear(); configure.mockClear(); extra.testApp = false; links.initial = 'ping://briefing'; });
    afterEach(redraw);

    it('only the real Vorian sets the alarm; the test app turns its own off', () => {
        syncBriefingAlarm(daily);
        expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: true }));
        extra.testApp = true;
        syncBriefingAlarm(daily);
        expect(configure).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    });

    // 1 January 2027: it opened at 8:00:04 behind the locked screen, was seen
    // 14 seconds later, and had already given up on saying the summary.
    it('behind a locked screen, the summary waits for the person', async () => {
        vi.useFakeTimers();
        try {
            for (const [link, later, times] of [['ping://briefing', 14_000, 1], ['ping://briefing', 9 * 60_000, 1], ['ping://briefing', 11 * 60_000, 0], ['ping://voz', 14_000, 0]] as const) {
                const navigate = vi.fn();
                dismiss.mockClear();
                app.currentState = 'background';
                links.initial = link;
                useVoiceLinks({ isReady: () => true, navigate }, { current: false });
                await vi.advanceTimersByTimeAsync(later);
                expect(navigate).not.toHaveBeenCalled();
                expect(dismiss).not.toHaveBeenCalled();
                app.change?.('active');
                expect(navigate, `${link} ${later}`).toHaveBeenCalledTimes(times);
                expect(dismiss).toHaveBeenCalledTimes(times);
                redraw();
            }
        } finally { vi.useRealTimers(); }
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
