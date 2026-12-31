import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateLine, updateNoticeFor } from '../src/utils/updateNoticePlace';

const { updates, app } = vi.hoisted(() => ({
    updates: { isEnabled: true, isEmbeddedLaunch: false, createdAt: null, checkForUpdateAsync: vi.fn(), fetchUpdateAsync: vi.fn(), reloadAsync: vi.fn() },
    app: { currentState: 'active', change: null as null | ((state: string) => void) },
}));
vi.mock('expo-updates', () => updates);
vi.mock('react-native', () => ({ AppState: { get currentState() { return app.currentState; }, addEventListener: (_: string, change: any) => { app.change = change; return { remove() { app.change = null; } }; } } }));

const load = async () => { vi.resetModules(); (globalThis as any).__DEV__ = false; return import('../src/utils/appUpdate'); };

describe('a newer Vorian is told on opening', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        updates.checkForUpdateAsync.mockReset().mockResolvedValue({ isAvailable: false });
        updates.fetchUpdateAsync.mockReset().mockResolvedValue({});
        updates.reloadAsync.mockReset().mockResolvedValue(undefined);
    });

    it('is downloaded first and then announced', async () => {
        updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
        const { watchForUpdates, appUpdate } = await load();
        watchForUpdates();
        expect(appUpdate().state).toBe('looking');
        await vi.advanceTimersByTimeAsync(0);
        expect(updates.fetchUpdateAsync).toHaveBeenCalledTimes(1);
        expect(appUpdate().state).toBe('ready');
    });
    it('without connection it tries again by itself', async () => {
        updates.checkForUpdateAsync.mockRejectedValueOnce(new Error('sin red')).mockResolvedValue({ isAvailable: true });
        const { watchForUpdates, appUpdate } = await load();
        watchForUpdates();
        await vi.advanceTimersByTimeAsync(0);
        expect(appUpdate().state).toBe('failed');
        await vi.advanceTimersByTimeAsync(20_000);
        expect(appUpdate().state).toBe('ready');
    });
    it('«Más tarde» lasts until Vorian is opened again', async () => {
        updates.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
        const { watchForUpdates, appUpdate, postponeUpdate } = await load();
        watchForUpdates();
        await vi.advanceTimersByTimeAsync(0);
        postponeUpdate();
        expect(appUpdate().postponed).toBe(true);
        app.change?.('active');
        expect(appUpdate()).toMatchObject({ state: 'ready', postponed: false });
        updates.reloadAsync.mockRejectedValueOnce(new Error('no'));
        const { applyUpdate } = await import('../src/utils/appUpdate');
        expect(await applyUpdate()).toBe(false);
        expect(appUpdate().applying).toBe(false);
    });
    it('never over a call, a drive, the voice, the lock or what is being written', () => {
        const now = { ready: true, locked: false, micBusy: false, route: 'ConversationsList', postponed: false };
        expect(updateNoticeFor(now)).toBe('card');
        expect(updateNoticeFor({ ...now, postponed: true })).toBe('reminder');
        expect(updateNoticeFor({ ...now, route: 'Chat' })).toBe('reminder');
        for (const not of [{ ready: false }, { locked: true }, { micBusy: true }, { route: 'IncomingCall' }, { route: 'Driving' }, { route: undefined }]) {
            expect(updateNoticeFor({ ...now, ...not })).toBeNull();
        }
    });
    it('Ajustes says which one is in use', () => {
        expect(updateLine('current', new Date(2026, 11, 31, 11, 5))).toBe('Tienes la última versión, del 31 dic a las 11:05');
        expect(updateLine('ready', null)).toContain('Toca para actualizar');
    });
});
