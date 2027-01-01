import { beforeEach, describe, expect, it, vi } from 'vitest';

// The real AuthProvider, run by hand: its state lives in `cells` and its
// effects run once, so each start of the app can be played step by step.
const h = vi.hoisted(() => ({
    cells: [] as any[], at: 0, effects: [] as (() => any)[],
    safe: null as string | null, store: new Map<string, string>(),
    listen: null as any, session: null as any, profile: null as any,
}));
vi.mock('react', () => {
    const cell = (make: () => any) => { const i = h.at++; if (!(i in h.cells)) h.cells[i] = make(); return i; };
    const api = {
        createContext: (v: any) => ({ Provider: 'Provider', v }), useContext: (c: any) => c.v,
        useState: (v: any) => { const i = cell(() => v); return [h.cells[i], (n: any) => { h.cells[i] = typeof n === 'function' ? n(h.cells[i]) : n; }]; },
        useRef: (v: any) => h.cells[cell(() => ({ current: v }))],
        useCallback: (f: any) => h.cells[cell(() => f)],
        useEffect: (f: any) => { h.effects.push(f); },
        createElement: (_: any, props: any) => ({ props }),
    };
    return { ...api, default: api };
});
vi.mock('react/jsx-dev-runtime', () => ({ jsxDEV: (_: any, props: any) => ({ props }), Fragment: 'f' }));
vi.mock('react/jsx-runtime', () => ({ jsx: (_: any, props: any) => ({ props }), jsxs: (_: any, props: any) => ({ props }), Fragment: 'f' }));
vi.mock('expo-secure-store', () => ({ getItemAsync: async () => h.safe }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
    getItem: async (k: string) => h.store.get(k) ?? null,
    setItem: async (k: string, v: string) => { h.store.set(k, v); },
    removeItem: async (k: string) => { h.store.delete(k); },
} }));
vi.mock('../src/lib/supabase', () => {
    const query: any = { select: () => query, eq: () => query, update: () => query, then: undefined, maybeSingle: () => h.profile };
    return { SESSION_KEY: 'k', supabase: {
        from: () => query,
        auth: { getSession: () => h.session, onAuthStateChange: (f: any) => { h.listen = f; return { data: { subscription: { unsubscribe() {} } } }; } },
    } };
});
vi.mock('expo-localization', () => ({ getLocales: () => [] }));
vi.mock('expo-linking', () => ({ getInitialURL: async () => null, addEventListener: () => ({ remove() {} }) }));
vi.mock('../src/utils/offlineQueueStorage', () => ({ clearOfflineMessageQueue: async () => undefined }));
vi.mock('../src/lib/privateFiles', () => ({ clearPrivateFileReadCache: () => undefined }));
vi.mock('../src/utils/timeZone', () => ({ getDeviceTimeZone: () => 'America/Santiago' }));
vi.mock('../src/utils/briefingAlarm', () => ({ stopBriefingAlarm: () => undefined }));
vi.mock('../src/utils/appTelemetry', () => ({ sayHello: async () => undefined }));
vi.mock('../src/utils/drivingAccount', () => ({ setDrivingAccount: () => undefined }));

const ana = { access_token: 'a', refresh_token: 'r', user: { id: 'ana' } };
const profile = { id: 'ana', full_name: 'Ana', email: '', avatar_url: null, phone: '+56912345678' };
const never = new Promise<never>(() => undefined);
const settle = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
let provider: any;
const shown = () => { h.at = 0; h.effects = []; return provider({ children: null }).props.value; };
const start = async () => {
    vi.resetModules();
    provider = (await import('../src/context/AuthContext')).AuthProvider;
    h.cells = []; shown(); h.effects.forEach((run) => run()); await settle();
};

describe('Starting the app', () => {
    beforeEach(() => { h.safe = JSON.stringify(ana); h.store = new Map([['vorian.profile:ana', JSON.stringify(profile)]]); h.session = never; h.profile = never; });

    it('shows the chats while the internet has not answered at all', async () => {
        await start();
        expect(shown()).toMatchObject({ initialized: true, profileComplete: true, user: { id: 'ana' }, profile: { full_name: 'Ana' } });
    });

    it('without a copy it waits, as always', async () => {
        h.store.clear();
        await start();
        expect(shown()).toMatchObject({ initialized: false, user: null, profileComplete: null });
    });

    it('without internet the person stays in, and the renewed session arrives later', async () => {
        h.session = Promise.resolve({ data: { session: null }, error: {} });
        await start();
        h.listen('INITIAL_SESSION', null); await settle();
        expect(shown()).toMatchObject({ user: { id: 'ana' }, profileComplete: true });
        h.listen('TOKEN_REFRESHED', { ...ana, access_token: 'new' }); await settle();
        expect(shown()).toMatchObject({ session: { access_token: 'new' }, profileComplete: true });
    });

    it('a session the server no longer accepts goes to the entrance', async () => {
        await start();
        h.safe = null;
        h.listen('INITIAL_SESSION', null); await settle();
        expect(shown()).toMatchObject({ user: null, session: null, profileComplete: null });
    });

    it('leaving shows nothing of that person, nor does drawing the app again', async () => {
        await start();
        h.safe = null;
        h.listen('SIGNED_OUT', null); await settle();
        expect(shown()).toMatchObject({ user: null, profile: null });
        expect(h.store.size).toBe(0);
        h.cells = []; shown(); h.effects.forEach((run) => run()); await settle();
        expect(shown()).toMatchObject({ user: null, initialized: false });
    });
});
