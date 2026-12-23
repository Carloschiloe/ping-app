import { beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

const { db, sendPush } = vi.hoisted(() => ({
    db: { inFocus: [] as string[], failFocus: false, updated: [{ id: 'yo' }] as any[], lastUpdate: null as any },
    sendPush: vi.fn(async () => ({ data: [] })),
}));

vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            let focusCheck = false;
            let single = false;
            const query: any = {
                select: () => query, eq: () => query, neq: () => query, in: () => query,
                update: (value: any) => { db.lastUpdate = value; return query; },
                gt: () => { focusCheck = true; return query; },
                single: () => { single = true; return query; },
                then: (ok: any, bad: any) => Promise.resolve(answer()).then(ok, bad),
            };
            const answer = () => {
                if (focusCheck) {
                    return db.failFocus
                        ? { data: null, error: { code: '42703', message: 'column profiles.focus_until does not exist' } }
                        : { data: db.inFocus.map((id) => ({ id })), error: null };
                }
                if (single) return { data: { full_name: 'Ana' }, error: null };
                if (table === 'conversation_participants') {
                    return { data: ['beto', 'caro'].map((id) => ({ user_id: id, profiles: { expo_push_token: `token-${id}` } })), error: null };
                }
                return { data: db.updated, error: null };
            };
            return query;
        },
    },
}));
vi.mock('../src/services/notification.service', () => ({ NotificationService: { sendPushNotifications: sendPush } }));
vi.mock('../src/utils/authz', async (original) => ({ ...(await original<any>()), assertConversationParticipant: vi.fn() }));
vi.mock('../src/services/accountSafety.service', async (original) => ({ ...(await original<any>()), assertDirectChatNotBlocked: vi.fn() }));

import { pingConversation } from '../src/controllers/conversation.controller';
import { setFocus, withoutPeopleInFocus } from '../src/services/focusMode.service';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf-8');
const ping = async () => {
    const res: any = { status: vi.fn(() => res), json: vi.fn(() => res) };
    await pingConversation({ user: { id: 'ana' }, params: { id: 'chat' } } as any, res);
    return res;
};

describe('Modo foco', () => {
    beforeEach(() => { db.inFocus = []; db.failFocus = false; db.updated = [{ id: 'yo' }]; sendPush.mockClear(); });

    it('holds the notice only for the person in focus', async () => {
        db.inFocus = ['beto'];
        await ping();
        expect(sendPush).toHaveBeenCalledTimes(1);
        expect((sendPush.mock.calls as any)[0][0].to).toEqual(['token-caro']);
    });

    it('sends nothing when everyone is in focus, and still answers well', async () => {
        db.inFocus = ['beto', 'caro'];
        const res = await ping();
        expect(sendPush).not.toHaveBeenCalled();
        expect(res.json).toHaveBeenCalledWith({ success: true });
    });

    it('notifies everyone if the column is not there yet', async () => {
        db.failFocus = true;
        expect([...await withoutPeopleInFocus(['beto', 'caro'])]).toEqual(['beto', 'caro']);
    });

    it('never says it is on when nothing was saved', async () => {
        db.updated = [];
        await expect(setFocus('yo', 30)).rejects.toThrow();
        db.updated = [{ id: 'yo' }];
        const until = await setFocus('yo', 30);
        expect(Math.round((Date.parse(until!) - Date.now()) / 60_000)).toBe(30);
        expect(await setFocus('yo', 0)).toBeNull();
        expect(db.lastUpdate).toEqual({ focus_until: null });
    });

    it('quiets messages and commitment news, never calls or my own reminders', () => {
        expect(read('controllers/conversation.controller.ts').match(/await withoutPeopleInFocus/g)).toHaveLength(1);
        expect(read('services/messageNotice.service.ts')).toContain('await withoutPeopleInFocus(');
        expect(read('services/agreementNotice.service.ts')).toContain('await withoutPeopleInFocus(');
        expect(read('services/commitment.service.ts')).not.toContain('NotificationService');
        expect(read('services/operation.service.ts')).toContain('withoutPeopleInFocus([userId])');
        for (const file of ['controllers/agora.controller.ts', 'services/push.service.ts', 'services/assistant/assistantInitiative.service.ts']) {
            expect(read(file)).not.toContain('withoutPeopleInFocus');
        }
    });
});
