import { beforeEach, describe, expect, it, vi } from 'vitest';

const { store, api } = vi.hoisted(() => ({ store: new Map<string, string>(), api: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
    default: {
        getItem: async (k: string) => store.get(k) ?? null,
        setItem: async (k: string, v: string) => { store.set(k, v); },
        removeItem: async (k: string) => { store.delete(k); },
    },
}));
vi.mock('../src/api/client', () => ({ apiClient: api }));

import { focusLabel, focusUntil, isQuietedByFocus, loadFocus, setFocusMinutes } from '../src/utils/focusMode';

const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();
const message = { conversationId: 'c1' };

describe('Modo foco', () => {
    beforeEach(async () => {
        vi.useRealTimers();
        store.clear();
        api.get.mockReset().mockResolvedValue({ until: null });
        api.post.mockReset();
        await loadFocus('ana');
    });

    it('quiets messages and commitment news, not calls, the summary or my reminders', async () => {
        expect(isQuietedByFocus(message)).toBe(false);
        api.post.mockResolvedValue({ until: inMinutes(30) });
        await setFocusMinutes('ana', 30);
        expect(isQuietedByFocus(message)).toBe(true);
        expect(isQuietedByFocus({ type: 'commitment_resolved', conversationId: 'c1' })).toBe(true);
        expect(isQuietedByFocus({ type: 'incoming_call', conversationId: 'c1' })).toBe(false);
        expect(isQuietedByFocus({ type: 'ping_assistant', kind: 'daily_summary' })).toBe(false);
        expect(isQuietedByFocus({ commitmentId: 'x' })).toBe(false);
    });

    it('is not on if the server did not save it', async () => {
        api.post.mockRejectedValue(new Error('sin conexión'));
        await expect(setFocusMinutes('ana', 30)).rejects.toThrow();
        expect(focusUntil()).toBeNull();
        expect(store.size).toBe(0);
    });

    it('ends by itself', async () => {
        api.post.mockResolvedValue({ until: inMinutes(15) });
        await setFocusMinutes('ana', 15);
        vi.useFakeTimers({ now: Date.now() + 16 * 60_000 });
        expect(isQuietedByFocus(message)).toBe(false);
    });

    it('belongs to one account, and survives being offline', async () => {
        api.post.mockResolvedValue({ until: inMinutes(60) });
        await setFocusMinutes('ana', 60);
        api.get.mockRejectedValue(new Error('sin conexión'));
        expect(await loadFocus('beto')).toBeNull();
        expect(await loadFocus('ana')).not.toBeNull();
    });

    it('a slow answer does not undo a newer choice', async () => {
        let answer: (v: any) => void = () => undefined;
        api.get.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        const loading = loadFocus('ana');
        api.post.mockResolvedValue({ until: inMinutes(30) });
        await setFocusMinutes('ana', 30);
        answer({ until: null });
        await loading;
        expect(focusUntil()).not.toBeNull();
    });

    it('says the time left', () => {
        expect(focusLabel(Date.now() + 15 * 60_000)).toBe('15 min');
        expect(focusLabel(Date.now() + 60 * 60_000)).toBe('1 h');
        expect(focusLabel(Date.now() + 90 * 60_000)).toBe('1 h 30 min');
    });
});
