import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

// Whether there is a newer Vorian. It is looked for on opening and on coming
// back, downloaded on its own, and then the person is told: one tap puts it on.

/** `off`: this copy does not receive improvements (development). */
export type UpdateState = 'off' | 'looking' | 'current' | 'ready' | 'failed';
type Snapshot = { state: UpdateState; postponed: boolean; applying: boolean };

const LOOK_AGAIN_MS = 60_000;
const RETRY_MS = 20_000;
const RETRIES = 5;

let snapshot: Snapshot = { state: __DEV__ || !Updates.isEnabled ? 'off' : 'looking', postponed: false, applying: false };
let lookedAt = 0;
let running: Promise<void> | null = null;
let retry: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
const listeners = new Set<() => void>();

function set(change: Partial<Snapshot>): void {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((listener) => listener());
}

export const appUpdate = () => snapshot;
export function onAppUpdateChange(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

async function search(): Promise<void> {
    if (snapshot.state !== 'ready') set({ state: 'looking' });
    try {
        const found = await Updates.checkForUpdateAsync();
        if (found.isAvailable) await Updates.fetchUpdateAsync();
        failures = 0;
        lookedAt = Date.now();
        // One already downloaded stays ready even if nothing newer came out.
        if (found.isAvailable) set({ state: 'ready' });
        else if (snapshot.state !== 'ready') set({ state: 'current' });
    } catch {
        // No connection: it tries again by itself while Vorian is open.
        failures += 1;
        if (snapshot.state !== 'ready') set({ state: 'failed' });
        if (failures <= RETRIES && AppState.currentState === 'active') {
            retry = setTimeout(() => { retry = null; void lookForUpdate(); }, RETRY_MS);
        }
    }
}

export function lookForUpdate(asked = false): Promise<void> {
    if (snapshot.state === 'off') return Promise.resolve();
    if (running) return running;
    if (!asked && Date.now() - lookedAt < LOOK_AGAIN_MS) return Promise.resolve();
    if (retry) { clearTimeout(retry); retry = null; }
    running = search().finally(() => { running = null; });
    return running;
}

/** Looks now and every time Vorian comes back to the front. */
export function watchForUpdates(): () => void {
    void lookForUpdate();
    const front = AppState.addEventListener('change', (state) => {
        if (state !== 'active') return;
        failures = 0;
        // Coming back is opening it: the notice is shown again.
        if (snapshot.postponed) set({ postponed: false });
        void lookForUpdate();
    });
    return () => {
        front.remove();
        if (retry) { clearTimeout(retry); retry = null; }
    };
}

export const postponeUpdate = () => set({ postponed: true });

/** Vorian closes and opens again with the improvement. False when it could not. */
export async function applyUpdate(): Promise<boolean> {
    if (snapshot.applying) return true;
    set({ applying: true });
    try {
        await Updates.reloadAsync();
        return true;
    } catch {
        set({ applying: false, postponed: true });
        return false;
    }
}

/** When the Vorian in use was published; null when it came with the installation. */
export const inUseSince = (): Date | null => (Updates.isEmbeddedLaunch ? null : Updates.createdAt);
