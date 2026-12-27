import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

const phone = vi.hoisted(() => ({ safe: new Map<string, string>(), store: new Map<string, string>() }));
vi.mock('expo-secure-store', () => ({ getItemAsync: async (k: string) => phone.safe.get(k) ?? null }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: {
    getItem: async (k: string) => phone.store.get(k) ?? null,
    setItem: async (k: string, v: string) => { phone.store.set(k, v); },
    removeItem: async (k: string) => { phone.store.delete(k); },
} }));
vi.mock('../src/lib/supabase', () => ({ SESSION_KEY: 'sb-test-auth-token' }));

import { forgetSavedProfile, readSavedAccount, saveProfile } from '../src/utils/savedAccount';

const session = (id: string) => JSON.stringify({ access_token: 'a', refresh_token: 'r', user: { id } });
const profile = (id: string, full_name: string | null = 'Ana') => ({ id, full_name, email: '', avatar_url: null, phone: null });
const src = path.join(__dirname, '..', 'src');
const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
    f.isDirectory() ? files(path.join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [path.join(dir, f.name)] : []);

describe('Opening on what the phone already knows', () => {
    beforeEach(() => { phone.safe.clear(); phone.store.clear(); });

    it('opens as whoever was here last time', async () => {
        phone.safe.set('sb-test-auth-token', session('ana'));
        saveProfile('ana', profile('ana'));
        expect((await readSavedAccount())?.profile.full_name).toBe('Ana');
    });

    it('waits for the server without a session, a name, or with another person\'s copy', async () => {
        saveProfile('ana', profile('ana'));
        expect(await readSavedAccount()).toBeNull();
        phone.safe.set('sb-test-auth-token', session('beto'));
        expect(await readSavedAccount()).toBeNull();
        saveProfile('beto', profile('beto', ' '));
        expect(await readSavedAccount()).toBeNull();
        phone.safe.set('sb-test-auth-token', 'broken');
        expect(await readSavedAccount()).toBeNull();
    });

    it('leaving the account removes the copy', async () => {
        phone.safe.set('sb-test-auth-token', session('ana'));
        saveProfile('ana', profile('ana'));
        forgetSavedProfile('ana');
        expect(await readSavedAccount()).toBeNull();
        const auth = fs.readFileSync(path.join(src, 'context/AuthContext.tsx'), 'utf-8');
        expect(auth).toContain("if (event === 'SIGNED_OUT' && activeProfileId.current) forgetSavedProfile(activeProfileId.current);");
        expect(auth).toContain('earlyAccount = null;');
    });

    it('never shows the chats before knowing whether they are locked', () => {
        const app = fs.readFileSync(path.join(src, '..', 'App.tsx'), 'utf-8');
        expect(app).toContain('if (isLocked === null) return null;');
    });

    it('loads one language and one icon set, not all of them', () => {
        for (const file of [...files(src), path.join(src, '..', 'App.tsx')]) {
            expect(fs.readFileSync(file, 'utf-8'), file).not.toMatch(/from '(date-fns|date-fns\/locale|@expo\/vector-icons)'/);
        }
    });
});
