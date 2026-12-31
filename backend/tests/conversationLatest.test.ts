import { describe, expect, it, vi } from 'vitest';
import { createSupabaseAdminMock, setSupabaseAdminMock, supabaseAdminMockModule } from './helpers/supabaseMock';

vi.mock('../src/lib/supabaseAdmin', () => supabaseAdminMockModule());

async function markFor(rows: any[] | null, error: any = null) {
    setSupabaseAdminMock(createSupabaseAdminMock({ conversation_participants: [{ data: rows, error }] }));
    const { latest } = await import('../src/controllers/conversation.controller');
    const res: any = { status: vi.fn(() => res), json: vi.fn(() => res) };
    await latest({ user: { id: 'u1' } } as any, res);
    return { status: res.status.mock.calls[0]?.[0], body: res.json.mock.calls[0][0] };
}
const chat = (id: string, last: string | null) => ({ conversation_id: id, conversations: { last_message_id: last } });

describe('GET /conversations/latest', () => {
    it('changes with a new message or a new chat, not with the order, and shows no ids', async () => {
        const base = (await markFor([chat('c1', 'm1'), chat('c2', null)])).body.latest;
        expect((await markFor([chat('c2', null), chat('c1', 'm1')])).body.latest).toBe(base);
        expect((await markFor([chat('c1', 'm2'), chat('c2', null)])).body.latest).not.toBe(base);
        expect((await markFor([chat('c1', 'm1'), chat('c2', null), chat('c3', null)])).body.latest).not.toBe(base);
        expect(base).toMatch(/^[0-9a-f]{64}$/);
    });
    it('answers 500 when the database fails', async () => {
        expect((await markFor(null, { message: 'x' })).status).toBe(500);
    });
});
