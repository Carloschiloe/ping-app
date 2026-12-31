import { beforeEach, describe, expect, it, vi } from 'vitest';

const { disk } = vi.hoisted(() => ({ disk: new Map<string, string>() }));
vi.mock('@react-native-async-storage/async-storage', () => ({
    default: {
        getItem: async (k: string) => disk.get(k) ?? null,
        setItem: async (k: string, v: string) => { disk.set(k, v); },
        removeItem: async (k: string) => { disk.delete(k); },
    },
}));

import { draftOf, keepDraft, openDrafts } from '../src/utils/chatDrafts';

const saved = (user: string) => JSON.parse(disk.get(`vorian.drafts:${user}`) ?? '{}');

describe('what was written and not sent stays in its chat', () => {
    beforeEach(async () => { vi.useFakeTimers(); await openDrafts(null); disk.clear(); });

    it('keeps it with who was mentioned, on the phone too, until it is sent', async () => {
        await openDrafts('ana');
        keepDraft('c1', 'mañana te ', 'beto');
        vi.runAllTimers();
        expect(draftOf('c1')).toEqual({ text: 'mañana te ', mentionedUserId: 'beto' });
        expect(saved('ana').c1.text).toBe('mañana te ');
        keepDraft('c1', '');
        vi.runAllTimers();
        expect(draftOf('c1')).toBeUndefined();
        expect(saved('ana')).toEqual({});
    });

    it('comes back after closing Vorian, and an empty chat opened early does not erase it', async () => {
        disk.set('vorian.drafts:ana', JSON.stringify({ c1: { text: 'hola' } }));
        const reading = openDrafts('ana');
        keepDraft('c1', '');
        await reading;
        expect(draftOf('c1')?.text).toBe('hola');
    });

    it('leaves the phone with its account', async () => {
        await openDrafts('ana');
        keepDraft('c1', 'privado');
        vi.runAllTimers();
        await openDrafts('beto');
        expect(draftOf('c1')).toBeUndefined();
        expect(disk.has('vorian.drafts:ana')).toBe(false);
    });

    it('never stores a link that carries a password', async () => {
        await openDrafts('ana');
        keepDraft('c1', 'https://x.cl/a?token=abc');
        vi.runAllTimers();
        expect(saved('ana')).toEqual({});
    });
});
