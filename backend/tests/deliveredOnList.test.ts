import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ rows: [] as any[], asked: [] as any[], rpc: [] as any[], fail: false }));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            const call: any = { table, filters: [] };
            state.asked.push(call);
            const chain: any = {
                select: () => chain,
                eq: (...a: any[]) => { call.filters.push(['eq', ...a]); return chain; },
                is: (...a: any[]) => { call.filters.push(['is', ...a]); return chain; },
                limit: async () => (state.fail ? { data: null, error: new Error('x') } : { data: state.rows, error: null }),
            };
            return chain;
        },
        rpc: async (name: string, args: any) => { state.rpc.push([name, args]); return { data: {}, error: null }; },
    },
}));
import { markWaitingAsDelivered } from '../src/services/messagingApplication.service';

describe('a phone that fetched its chats has received their messages', () => {
    beforeEach(() => { state.rows = []; state.asked = []; state.rpc = []; state.fail = false; });

    it('marks delivered, never read, only what this person was still waiting for', async () => {
        state.rows = Array.from({ length: 23 }, (_, i) => ({ message_id: `m${i}` }));
        expect(await markWaitingAsDelivered('ana')).toBe(23);
        expect(state.asked[0]).toEqual({ table: 'message_receipts', filters: [['eq', 'user_id', 'ana'], ['is', 'delivered_at', null]] });
        expect(state.rpc).toHaveLength(23);
        for (const [name, args] of state.rpc) {
            expect(name).toBe('mark_message_receipt');
            expect(args).toMatchObject({ p_state: 'delivered', p_actor_user_id: 'ana' });
        }
    });

    it('with nothing waiting it writes nothing, so phones do not wake each other in a loop', async () => {
        expect(await markWaitingAsDelivered('ana')).toBe(0);
        expect(state.rpc).toHaveLength(0);
    });

    it('the list of chats neither waits for it nor fails with it', async () => {
        state.fail = true;
        await expect(markWaitingAsDelivered('ana')).rejects.toThrow();
        const source = fs.readFileSync(path.join(__dirname, '../src/controllers/conversation.controller.ts'), 'utf8');
        expect(source).toMatch(/void Promise\.resolve\(\)\.then\(\(\) => markWaitingAsDelivered\(userId\)\)\s*\.catch\(/);
    });
});
