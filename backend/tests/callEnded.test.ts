import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, sendPush } = vi.hoisted(() => ({
    db: { caller: 'ana', version: '1.0.10' as string | null },
    sendPush: vi.fn(async (_messages: any) => ({ data: [] })),
}));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            const query: any = {};
            for (const name of ['select', 'eq', 'neq', 'in', 'not', 'order', 'maybeSingle']) query[name] = () => query;
            let one = false;
            query.single = () => { one = true; return query; };
            query.then = (ok: any, bad: any) => Promise.resolve({
                data: table === 'calls' ? { id: 'x', conversation_id: 'c1', meta: { callerId: db.caller, callType: 'video' } }
                    : table === 'profiles' ? (one ? { full_name: 'Ana' } : [{ id: 'beto', expo_push_token: 'ExponentPushToken[b]' }])
                        : table === 'conversation_participants' ? [{ user_id: 'beto' }]
                            : table === 'app_installs' ? [{ user_id: 'beto', app_version: db.version }, { user_id: 'beto', app_version: '1.0.3' }]
                                : { conversation_type: 'direct' },
                error: null,
            }).then(ok, bad);
            return query;
        },
    },
}));
vi.mock('../src/services/notification.service', () => ({ NotificationService: { sendPushNotifications: sendPush } }));
vi.mock('../src/utils/authz', async (original) => ({ ...(await original<any>()), assertConversationParticipant: vi.fn() }));

import { endCall } from '../src/controllers/agora.controller';
import { ringsByItself } from '../src/utils/appVersion';
import { androidAssetLinks } from '../src/legal/invite';

const callId = '11111111-2222-4333-8444-555555555555';
const end = async (body: any, user = 'ana') => {
    const res: any = { code: 0, body: null, status(code: number) { this.code = code; return this; }, json(value: any) { this.body = value; return this; } };
    await endCall({ user: { id: user }, body } as any, res);
    return res;
};

describe('the caller hangs up before anyone answers', () => {
    beforeEach(() => { sendPush.mockClear(); db.caller = 'ana'; db.version = '1.0.10'; });

    it('tells the phones that ring by themselves, without showing anything by itself', async () => {
        expect((await end({ callId })).body).toEqual({ ok: true, notified: 1 });
        const [message] = sendPush.mock.calls[0][0];
        expect(message).toMatchObject({ to: 'ExponentPushToken[b]', priority: 'high', data: { type: 'call_ended', conversationId: 'c1', callId, callType: 'video', callerName: 'Ana' } });
        expect(message).not.toHaveProperty('title');
        expect(message).not.toHaveProperty('body');
    });

    it('older apps are left as they are', async () => {
        for (const version of ['1.0.9', '1.0.8', null]) {
            db.version = version;
            expect((await end({ callId })).body).toEqual({ ok: true, notified: 0 });
        }
        expect(sendPush).not.toHaveBeenCalled();
    });

    it('only who made the call can end it', async () => {
        db.caller = 'beto';
        expect((await end({ callId })).code).toBe(404);
        expect((await end({ callId: 'x' })).code).toBe(400);
        expect(sendPush).not.toHaveBeenCalled();
    });

    it('compares versions by number, not by letter', () => {
        expect(['1.0.10', '1.0.11', '1.1.0', '2.0.0'].every(ringsByItself)).toBe(true);
        expect([null, '', 'x', '1.0.9', '0.9.99'].some(ringsByItself)).toBe(false);
    });

    it('invitation links belong to the installed Vorian', () => {
        const [link] = androidAssetLinks();
        expect(link.target.package_name).toBe('com.carloschiloe.ping');
        for (const print of link.target.sha256_cert_fingerprints) expect(print).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
    });
});
