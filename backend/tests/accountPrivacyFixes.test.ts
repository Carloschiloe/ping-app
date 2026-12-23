import { describe, expect, it, vi } from 'vitest';
import { createSupabaseAdminMock, setSupabaseAdminMock, supabaseAdminMockModule } from './helpers/supabaseMock';

vi.mock('../src/lib/supabaseAdmin', () => supabaseAdminMockModule());

const responseMock = () => {
    const res: any = { status: vi.fn(() => res), json: vi.fn(() => res) };
    return res;
};
const seen = '2026-12-22T10:00:00Z';
const person = (id: string) => ({ conversation_id: 'c1', user_id: id, role: 'member', profiles: { id, full_name: id, last_seen: seen } });

async function listWith(over: { lastRead?: string | null; privacy?: any; receipts?: any[] }) {
    const mock = createSupabaseAdminMock({
        conversation_participants: [
            { data: [{ conversation_id: 'c1', archived_at: null, marked_unread_at: null, last_read_at: over.lastRead ?? null }], error: null },
            { data: [person('u1'), person('u2')], error: null },
        ],
        profiles: [over.privacy ?? { data: [{ id: 'u2', privacy_last_seen: true }], error: null }],
        conversations: [{ data: [{ id: 'c1', conversation_type: 'direct', name: null, deleted_at: null }], error: null }],
        messages: [{ data: [], error: null }],
        message_receipts: [{ data: over.receipts ?? [], error: null }],
    });
    setSupabaseAdminMock(mock);
    const { list } = await import('../src/controllers/conversation.controller');
    const res = responseMock();
    await list({ user: { id: 'u1' } } as any, res);
    return res.json.mock.calls[0][0].conversations[0];
}

describe('«Última vez en línea» is respected', () => {
    it('is sent only when the person allows it, and never when it cannot be known', async () => {
        expect((await listWith({})).otherUser.last_seen).toBe(seen);
        expect((await listWith({ privacy: { data: [{ id: 'u2', privacy_last_seen: false }], error: null } })).otherUser.last_seen).toBeNull();
        expect((await listWith({ privacy: { data: null, error: { message: 'x' } } })).otherUser.last_seen).toBeNull();
    });
});

describe('chats opened with read receipts off stop showing as unread', () => {
    it('counts only what arrived after the chat was opened', async () => {
        const receipt = (at: string) => ({ message_id: at, messages: { conversation_id: 'c1', metadata: {}, deleted_at: null, created_at: at } });
        const conversation = await listWith({
            lastRead: '2026-12-22T09:00:00.000Z',
            receipts: [receipt('2026-12-22T08:00:00+00:00'), receipt('2026-12-22T09:30:00+00:00')],
        });
        expect(conversation.unreadCount).toBe(1);
    });
});

describe('one phone, one account for notices', () => {
    it('takes the phone away from the previous account before giving it to this one', async () => {
        const mock = createSupabaseAdminMock({ profiles: [{ data: null, error: null }, { data: null, error: null }] });
        setSupabaseAdminMock(mock);
        const { saveToken } = await import('../src/controllers/push.controller');
        const res = responseMock();
        await saveToken({ user: { id: 'u1' }, body: { token: 'ExponentPushToken[abc]' } } as any, res);
        expect(mock.getUpdateCalls('profiles')).toEqual([{ expo_push_token: null }, { expo_push_token: 'ExponentPushToken[abc]' }]);
        expect(res.json).toHaveBeenCalledWith({ success: true });
    });

    it('signing out forgets only this phone, only for me', async () => {
        const mock = createSupabaseAdminMock({ profiles: [{ data: null, error: null }] });
        setSupabaseAdminMock(mock);
        const { forgetToken } = await import('../src/controllers/push.controller');
        await forgetToken({ user: { id: 'u1' }, body: { token: 'T' } } as any, responseMock());
        expect(mock.getEqCalls('profiles')).toEqual(expect.arrayContaining([['id', 'u1'], ['expo_push_token', 'T']]));
    });
});
