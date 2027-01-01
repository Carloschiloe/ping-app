import { Expo, ExpoPushMessage, ExpoPushTicket } from 'expo-server-sdk';
import { supabaseAdmin } from '../lib/supabaseAdmin';
import {
    alreadySentDeliveryKeys,
    buildNotificationDeliveryKey,
    claimNotificationDelivery,
    completeNotificationDelivery,
    failNotificationDelivery,
    type NotificationDeliveryIdentity,
} from './notificationDeliveryLedger.service';
import {
    FIRST_REMINDER_MS,
    LATE_LIMIT_MS,
    remindersFor,
    reminderText,
    type DueCommitment,
    type Reminder,
} from '../utils/dueReminders';

const expo = new Expo();

type Person = { pushToken: string | null; timezone: string; firstName: string | null };

async function loadPeople(userIds: string[]): Promise<Map<string, Person>> {
    const people = new Map<string, Person>();
    if (userIds.length === 0) return people;
    const { data, error } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name, timezone, expo_push_token')
        .in('id', userIds);
    if (error) throw error;
    for (const row of data || []) {
        people.set(row.id, {
            pushToken: row.expo_push_token && Expo.isExpoPushToken(row.expo_push_token) ? row.expo_push_token : null,
            timezone: row.timezone || 'America/Santiago',
            firstName: row.full_name?.trim().split(/\s+/)[0] || null,
        });
    }
    return people;
}

/** Who said yes to each agreement, by proposal. Proposing the date that was agreed is a yes too. */
async function loadParticipants(commitments: DueCommitment[]): Promise<Map<string, string[]>> {
    const participants = new Map<string, string[]>();
    const proposalIds = commitments
        .filter((c) => c.type === 'meeting' && c.proposal_id)
        .map((c) => c.proposal_id as string);
    if (proposalIds.length === 0) return participants;
    const { data, error } = await supabaseAdmin
        .from('commitment_proposal_responses')
        .select('proposal_id, participant_user_id')
        .in('proposal_id', proposalIds)
        .in('status', ['approved', 'counter_proposed']);
    if (error) throw error;
    for (const row of data || []) {
        participants.set(row.proposal_id, [...(participants.get(row.proposal_id) || []), row.participant_user_id]);
    }
    return participants;
}

const identityOf = ({ commitment, userId, window }: Reminder): NotificationDeliveryIdentity => ({
    ownerUserId: userId,
    commitmentId: commitment.id,
    notificationKind: 'commitment_due',
    windowLabel: window,
    dueAt: commitment.due_at,
});

async function sendReminders(reminders: Reminder[], now: number): Promise<number> {
    const sent = await alreadySentDeliveryKeys(reminders.map((r) => buildNotificationDeliveryKey(identityOf(r))));
    const waiting = reminders.filter((r) => !sent.has(buildNotificationDeliveryKey(identityOf(r))));
    if (waiting.length === 0) return 0;

    const people = await loadPeople([...new Set(waiting.flatMap((r) => (r.owedBy ? [r.userId, r.owedBy] : [r.userId])))]);
    const claimedDeliveries: Array<{ deliveryKey: string; commitmentId: string }> = [];
    const messages: ExpoPushMessage[] = [];

    for (const reminder of waiting) {
        const person = people.get(reminder.userId);
        if (!person?.pushToken) continue;
        try {
            const claim = await claimNotificationDelivery(identityOf(reminder));
            if (!claim.claimed) continue;
            claimedDeliveries.push({ deliveryKey: claim.deliveryKey, commitmentId: reminder.commitment.id });
        } catch (err) {
            // One that cannot be claimed must not hold back the others.
            console.error('[Push] Could not claim a reminder:', err);
            continue;
        }
        const left = Date.parse(reminder.commitment.due_at) - now;
        messages.push({
            to: person.pushToken,
            sound: 'default',
            priority: 'high',
            // «En 5 minutos» is no use on a phone that turns on after the time.
            ...(left > 0 ? { ttl: Math.max(60, Math.ceil(left / 1000)) } : {}),
            ...reminderText(reminder, now, person.timezone, reminder.owedBy ? people.get(reminder.owedBy)?.firstName ?? null : null),
            data: { commitmentId: reminder.commitment.id },
        });
    }

    let messageOffset = 0;
    for (const chunk of expo.chunkPushNotifications(messages)) {
        const deliveries = claimedDeliveries.slice(messageOffset, messageOffset + chunk.length);
        messageOffset += chunk.length;
        let tickets: ExpoPushTicket[];
        try {
            tickets = await expo.sendPushNotificationsAsync(chunk);
        } catch (err) {
            // Tried again in 10 minutes, while it is still worth it.
            await Promise.all(deliveries.map(({ deliveryKey }) =>
                failNotificationDelivery(deliveryKey, err instanceof Error ? err.message : 'push_send_failed')
                    .catch((ledgerError) => console.error('[Push] Failed to record delivery failure:', ledgerError))));
            continue;
        }
        await Promise.all(deliveries.map(async ({ deliveryKey, commitmentId }, i) => {
            const ticket = tickets[i];
            try {
                if (ticket?.status === 'ok') {
                    // Not recorded means sent twice, so it is worth a second try.
                    await completeNotificationDelivery(deliveryKey, 'expo', ticket.id)
                        .catch(() => completeNotificationDelivery(deliveryKey, 'expo', ticket.id));
                    return;
                }
                const providerError = typeof ticket?.details?.error === 'string'
                    ? ticket.details.error
                    : 'provider_rejected_notification';
                await failNotificationDelivery(deliveryKey, `expo:${providerError} (commitment:${commitmentId})`);
            } catch (ledgerError) {
                console.error('[Push] Failed to record a delivery:', ledgerError);
            }
        }));
    }
    return messages.length;
}

// Cron job — runs every minute
export const checkDueCommitments = async () => {
    const now = Date.now();
    let sent = 0;
    try {
        const { data, error } = await supabaseAdmin
            .from('commitments')
            .select('id, title, type, owner_user_id, assigned_to_user_id, proposal_id, due_at, created_at')
            .in('status', ['accepted', 'in_progress'])
            .is('archived_at', null)
            .gte('due_at', new Date(now - LATE_LIMIT_MS).toISOString())
            .lte('due_at', new Date(now + FIRST_REMINDER_MS).toISOString());
        if (error) throw error;

        const commitments = (data || []) as DueCommitment[];
        const participants = await loadParticipants(commitments);
        const reminders = commitments.flatMap((c) => remindersFor(c, participants.get(c.proposal_id || '') || [], now));
        if (reminders.length > 0) sent = await sendReminders(reminders, now);
    } catch (err) {
        console.error('[Push] checkDueCommitments error:', err);
    } finally {
        console.info(`[Push] checkDueCommitments finished in ${Date.now() - now}ms (reminders: ${sent}).`);
    }
};

/**
 * True only when Expo accepted the request. Device delivery is not implied.
 */
export const sendPushWithAcceptance = async (pushToken: string, title: string, body: string, data?: Record<string, unknown>): Promise<boolean> => {
    if (!Expo.isExpoPushToken(pushToken)) {
        console.warn('[Push] Invalid push token rejected');
        return false;
    }
    try {
        const [ticket] = await expo.sendPushNotificationsAsync([{
            to: pushToken,
            sound: 'default',
            // Without this Android holds it until the phone is picked up.
            priority: 'high',
            title,
            body,
            ...(data ? { data } : {}),
        }]);
        if (ticket?.status === 'ok' && ticket.id) return true;
        console.warn('[Push] Expo did not accept notification:', ticket?.status === 'error'
            ? ticket.details?.error ?? 'rejected' : 'missing ticket');
    } catch {
        // Avoid logging provider payloads that may include a recipient or content.
        console.error('[Push] Expo request failed, acceptance unknown');
    }
    return false;
};

// Assistant turns are persisted independently. Their optional push is best effort.
export async function sendPushNotification(...args: Parameters<typeof sendPushWithAcceptance>): Promise<void> {
    await sendPushWithAcceptance(...args);
}
