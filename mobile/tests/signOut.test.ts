import { beforeEach, describe, expect, it, vi } from 'vitest';

const { disk, post, signOut } = vi.hoisted(() => ({ disk: new Map<string, string>(), post: vi.fn(), signOut: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({
    default: { getItem: async (k: string) => disk.get(k) ?? null, setItem: async (k: string, v: string) => { disk.set(k, v); } },
}));
vi.mock('../src/api/client', () => ({ apiClient: { post } }));
vi.mock('../src/lib/supabase', () => ({ supabase: { auth: { signOut } } }));

import { rememberPushToken, signOutHere } from '../src/utils/signOut';

describe('leaving the account on this phone', () => {
    beforeEach(() => { disk.clear(); post.mockReset().mockResolvedValue({}); signOut.mockReset().mockResolvedValue({ error: null }); });

    it('gives back the notices of this phone before closing the session', async () => {
        await rememberPushToken('T');
        expect(await signOutHere()).toBe(true);
        expect(post).toHaveBeenCalledWith('/push/token/forget', { token: 'T' }, {}, { timeoutMs: 5_000 });
        expect(post.mock.invocationCallOrder[0]).toBeLessThan(signOut.mock.invocationCallOrder[0]);
    });

    it('leaves even if that fails, and says when the session could not be closed', async () => {
        await rememberPushToken('T');
        post.mockRejectedValue(new Error('sin red'));
        expect(await signOutHere()).toBe(true);
        signOut.mockResolvedValue({ error: new Error('sin red') });
        expect(await signOutHere()).toBe(false);
    });
});
