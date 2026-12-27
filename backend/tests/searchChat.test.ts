import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ rows: [] as any[], calls: [] as any[][], assert: vi.fn() }));
vi.mock('../src/lib/supabaseAdmin', () => {
    const query: any = new Proxy({}, {
        get: (_target, name: string) => name === 'then'
            ? (resolve: any) => resolve({ data: db.rows, error: null })
            : (...args: any[]) => { db.calls.push([name, ...args]); return query; },
    });
    return { supabaseAdmin: { from: (...args: any[]) => { db.calls.push(['from', ...args]); return query; } } };
});
vi.mock('../src/utils/authz', async (original) => ({ ...await original<object>(), assertConversationParticipant: db.assert }));

import { searchConversation } from '../src/controllers/search.controller';
import { AppError } from '../src/utils/AppError';
import { anyColumnMatches, contentMatches, searchPattern } from '../src/utils/searchPattern';

const finds = (term: string, text: string) => new RegExp(searchPattern(term), 'iu').test(text);
const ask = async (q: unknown) => {
    const res: any = { status: vi.fn(() => res), json: vi.fn() };
    await searchConversation({ user: { id: 'yo' }, params: { id: 'c1' }, query: { q } } as any, res);
    return { status: res.status.mock.calls[0][0], body: res.json.mock.calls[0][0] };
};

describe('what is typed against what was written', () => {
    it('finds with or without accents and capitals', () => {
        expect(finds('camion', 'El CAMIÓN sale')).toBe(true);
        expect(finds('Mañana', 'lo veo manana')).toBe(true);
        expect(finds('manana', 'Mañana voy')).toBe(true);
        expect(finds('camion', 'caminó')).toBe(false);
    });
    it('takes signs as they are, never as a pattern', () => {
        expect(finds('$180.000', 'son $180.000')).toBe(true);
        expect(finds('$180.000', 'son $180x000')).toBe(false);
        expect(finds('¿vienes?', '¿Vienes? dime')).toBe(true);
        expect(finds('(a+)+', 'aaaa')).toBe(false);
    });
    it('quotes the pattern when several columns are asked at once', () => {
        expect(anyColumnMatches(['title', 'phone'], '\\+56,"')).toBe('title.imatch."\\\\+56,\\"",phone.imatch."\\\\+56,\\""');
    });
    it('an address inside an old attachment is not something that was said', () => {
        expect(contentMatches('[imagen]https://x.co/factura.jpg', 'factura')).toBe(false);
        expect(contentMatches('[document=Factura.pdf]https://x.co/1', 'factura')).toBe(true);
        expect(contentMatches('[document=Lista.pdf]https://x.co/1', 'https')).toBe(false);
    });
});

describe('searching one chat', () => {
    beforeEach(() => { db.rows = []; db.calls = []; db.assert.mockReset().mockResolvedValue(undefined); });

    it('answers where the word is, only in that chat', async () => {
        db.rows = [{ id: 'm2', content: 'La Factura', created_at: 'b' }, { id: 'm1', content: '[audio]https://x/factura', created_at: 'a' }];
        expect(await ask('factura')).toEqual({ status: 200, body: { results: [{ id: 'm2', createdAt: 'b' }], more: false } });
        expect(db.calls).toContainEqual(['eq', 'conversation_id', 'c1']);
        expect(db.calls).toContainEqual(['is', 'deleted_at', null]);
    });
    it('someone outside the chat finds nothing', async () => {
        db.assert.mockRejectedValue(new AppError('Not a participant', 403));
        expect((await ask('factura')).status).toBe(403);
        expect(db.calls).toEqual([]);
    });
    it('asks for at least two letters', async () => {
        expect((await ask(' a ')).status).toBe(400);
        expect((await ask(undefined)).status).toBe(400);
    });
});
