import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { RealtimeClient } from '@supabase/realtime-js';

// The real library over a pretend connection.
class Line {
    static last: Line;
    readyState = 0;
    onopen: any; onmessage: any; onclose: any; onerror: any; binaryType = '';
    constructor(public url: string) { Line.last = this; setTimeout(() => { this.readyState = 1; this.onopen?.({}); }, 1); }
    send(raw: any) {
        const [, ref, topic, event, payload] = JSON.parse(raw);
        const changes = event === 'phx_join' ? (payload.config.postgres_changes || []).map((x: any, i: number) => ({ ...x, id: i + 1 })) : undefined;
        setTimeout(() => this.emit(topic, 'phx_reply', { status: 'ok', response: changes ? { postgres_changes: changes } : {} }, ref), 1);
    }
    emit(topic: string, event: string, payload: any, ref: any = null) {
        this.onmessage?.({ data: JSON.stringify([null, ref, topic, event, payload]) });
    }
    close() { this.readyState = 3; this.onclose?.({}); }
}

const { holder } = vi.hoisted(() => ({ holder: { client: null as any } }));
vi.mock('../src/lib/supabase', () => ({
    supabase: {
        channel: (...args: any[]) => holder.client.channel(...args),
        getChannels: () => holder.client.getChannels(),
        removeChannel: (c: any) => holder.client.removeChannel(c),
    },
}));

import { ownTopic, releaseChannel, takeChannel } from '../src/lib/realtimeChannels';
import { supabase } from '../src/lib/supabase';

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

describe('each screen has its own live line', () => {
    beforeEach(() => { holder.client = new RealtimeClient('ws://x/realtime/v1', { params: { apikey: 'k' }, transport: Line as any }); });
    afterEach(() => { holder.client.disconnect(); });

    it('closing a chat does not cut the live updates of the chat list', async () => {
        const open = (topic: string) => supabase.channel(topic).on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => undefined).subscribe();
        const list = open(ownTopic('conversations-list'));
        const chat = open(ownTopic('conversations-list'));
        await settle();
        void supabase.removeChannel(chat);
        await settle();
        expect((list as any).state).toBe('joined');
        expect(supabase.getChannels()).toContain(list);
    });

    it('the chat hears who is typing even if the list was listening to the same chat', async () => {
        const listen = (onActivity: () => void) => takeChannel('presence-1', { config: { presence: { key: 'me' }, broadcast: { self: false } } })
            .on('presence', { event: 'sync' }, () => undefined)
            .on('broadcast', { event: 'activity' }, onActivity)
            .subscribe();
        const list = listen(() => undefined);
        await settle();
        const heard = vi.fn();
        const chat = listen(heard);
        await settle();
        // The list lets go of its line later: the chat's must stay.
        releaseChannel(list);
        await settle();
        Line.last.emit('realtime:presence-1', 'broadcast', { type: 'broadcast', event: 'activity', payload: {} });
        await settle();
        expect((chat as any).state).toBe('joined');
        expect(heard).toHaveBeenCalledTimes(1);
    });
});

it('lists and chats never share a fixed name for database changes', () => {
    const fixed = ['api/query-modules/conversations.ts', 'api/query-modules/commitments.ts', 'hooks/useChatMessages.ts']
        .filter((file) => /\.channel\((?!ownTopic\()/.test(readFileSync(join(__dirname, '../src', file), 'utf8')));
    expect(fixed).toEqual([]);
});
