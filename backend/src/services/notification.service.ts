import { Expo, ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { supabaseAdmin } from '../lib/supabaseAdmin';

interface PushMessage {
    to: string | string[];
    /** Without title and body nothing is shown: only Vorian receives it. */
    title?: string;
    body?: string;
    data?: any;
    sound?: 'default' | null;
    /** Android channel (its sound and vibration), e.g. «calls». */
    channelId?: string;
    /** Buttons of the notice, e.g. «Contestar» and «Rechazar». */
    categoryId?: string;
    priority?: 'default' | 'normal' | 'high';
    /** Seconds the notice is still worth delivering if the phone was off. */
    ttl?: number;
}

const expo = new Expo();

async function clearInvalidToken(token: string) {
    await supabaseAdmin
        .from('profiles')
        .update({ expo_push_token: null })
        .eq('expo_push_token', token);
}

function normalizeMessages(messages: PushMessage | PushMessage[]): ExpoPushMessage[] {
    const normalized = Array.isArray(messages) ? messages : [messages];
    const results: ExpoPushMessage[] = [];

    normalized.forEach((message) => {
        const targets = Array.isArray(message.to) ? message.to : [message.to];
        targets.forEach((token) => {
            if (!Expo.isExpoPushToken(token)) {
                console.warn('[push] Invalid Expo push token skipped');
                return;
            }

            results.push({
                to: token,
                title: message.title,
                body: message.body,
                data: message.data,
                ...(message.title || message.body ? { sound: message.sound === undefined ? 'default' as const : message.sound } : {}),
                ...(message.channelId ? { channelId: message.channelId } : {}),
                ...(message.categoryId ? { categoryId: message.categoryId } : {}),
                // Otherwise Android holds the notice while the phone rests.
                priority: message.priority ?? 'high',
                ...(message.ttl !== undefined ? { ttl: message.ttl } : {}),
            });
        });
    });

    return results;
}

async function handleTickets(messages: ExpoPushMessage[], tickets: ExpoPushTicket[]) {
    await Promise.all(
        tickets.map(async (ticket, index) => {
            if (ticket.status !== 'error') return;

            const details = (ticket as any).details;
            if (details?.error === 'DeviceNotRegistered') {
                const token = Array.isArray(messages[index].to) ? messages[index].to[0] : messages[index].to;
                if (typeof token === 'string') {
                    await clearInvalidToken(token);
                }
            }
        })
    );
}

export class NotificationService {
    static async sendPushNotifications(messages: PushMessage | PushMessage[]) {
        const preparedMessages = normalizeMessages(messages);
        if (preparedMessages.length === 0) {
            return { data: [], skipped: true };
        }

        const tickets: ExpoPushTicket[] = [];

        try {
            const chunks = expo.chunkPushNotifications(preparedMessages);
            for (const chunk of chunks) {
                const chunkTickets = await expo.sendPushNotificationsAsync(chunk);
                tickets.push(...chunkTickets);
            }

            await handleTickets(preparedMessages, tickets);
            return { data: tickets };
        } catch (error) {
            console.error('[push] Error sending Expo push notification', error);
            throw error;
        }
    }
}
