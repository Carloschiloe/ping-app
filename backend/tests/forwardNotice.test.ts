import { beforeEach, describe, expect, it, vi } from 'vitest';

// A forwarded message reaches the other phone like any other message.

const world = vi.hoisted(() => ({ result: {} as any, fail: null as any, blocked: false }));
const notify = vi.hoisted(() => vi.fn(async () => undefined));

vi.mock('../src/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }));
vi.mock('../src/services/messageNotice.service', () => ({ notifyNewMessage: notify }));
vi.mock('../src/services/messagingApplication.service', () => ({
    forwardMessage: async () => { if (world.fail) throw world.fail; return world.result; },
    markConversationRead: vi.fn(), markConversationUnread: vi.fn(),
}));
vi.mock('../src/services/message.service', () => ({ processUserMessage: vi.fn() }));
vi.mock('../src/services/sharedContent.service', () => ({ getLegacyConversationMedia: vi.fn(), getSharedContent: vi.fn() }));
vi.mock('../src/services/accountSafety.service', () => ({
    assertDirectChatNotBlocked: async () => { if (world.blocked) throw new AppError('Blocked', 403); },
}));

import { AppError } from '../src/utils/AppError';
import { forwardMessage } from '../src/controllers/conversation.controller';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
async function forward() {
    const res: any = { code: 0, status(code: number) { this.code = code; return this; }, json: vi.fn() };
    await forwardMessage({ user: { id: 'ale' }, params: { id: id(1), messageId: id(2) }, body: { targetConversationId: id(3) } } as any, res);
    return res.code;
}

beforeEach(() => {
    notify.mockClear();
    Object.assign(world, { result: { message: { content: 'La reunión es a las 5' }, idempotentReplay: false }, fail: null, blocked: false });
});

describe('forwarding a message', () => {
    it('tells the chat it goes to, not the one it came from', async () => {
        expect(await forward()).toBe(201);
        expect(notify.mock.calls).toEqual([['ale', id(3), 'La reunión es a las 5']]);
    });

    it('a repeated request is not told twice', async () => {
        world.result.idempotentReplay = true;
        expect(await forward()).toBe(200);
        expect(notify).not.toHaveBeenCalled();
    });

    it('an attachment without text still says something', async () => {
        world.result.message.content = null;
        await forward();
        expect(notify.mock.calls[0]).toEqual(['ale', id(3), 'Mensaje reenviado']);
    });

    it('nothing is told when it was not forwarded', async () => {
        world.fail = new AppError('Message not found in this conversation', 404);
        expect(await forward()).toBe(404);
        world.fail = null; world.blocked = true;
        expect(await forward()).toBe(403);
        expect(notify).not.toHaveBeenCalled();
    });
});
