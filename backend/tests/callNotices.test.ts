import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sent } = vi.hoisted(() => ({ sent: [] as any[] }));
vi.mock('expo-server-sdk', () => ({
    Expo: class {
        static isExpoPushToken = () => true;
        chunkPushNotifications(messages: any[]) { return [messages]; }
        async sendPushNotificationsAsync(messages: any[]) { sent.push(...messages); return messages.map(() => ({ status: 'ok', id: '1' })); }
    },
}));
vi.mock('../src/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }));

import { NotificationService } from '../src/services/notification.service';

describe('Call notices reach the phone as calls', () => {
    beforeEach(() => { sent.length = 0; });

    it('keeps the call channel, its buttons, the priority and how long it is valid', async () => {
        await NotificationService.sendPushNotifications({
            to: 'ExponentPushToken[x]', title: 't', body: 'b',
            channelId: 'calls', categoryId: 'incoming_call', priority: 'high', ttl: 45,
        });
        expect(sent[0]).toMatchObject({ channelId: 'calls', categoryId: 'incoming_call', priority: 'high', ttl: 45, sound: 'default' });
    });

    it('a normal message arrives at once, also while the phone rests', async () => {
        await NotificationService.sendPushNotifications({ to: 'ExponentPushToken[x]', title: 't', body: 'b', data: { conversationId: 'c' } });
        expect(sent[0]).toEqual({ to: 'ExponentPushToken[x]', title: 't', body: 'b', data: { conversationId: 'c' }, sound: 'default', priority: 'high' });
    });
});
