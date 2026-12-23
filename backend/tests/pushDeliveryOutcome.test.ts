import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fromMock, rpcMock, chunkMock, sendMock, isExpoPushTokenMock } = vi.hoisted(() => ({
    fromMock: vi.fn(),
    rpcMock: vi.fn(),
    chunkMock: vi.fn(),
    sendMock: vi.fn(),
    isExpoPushTokenMock: vi.fn(() => true),
}));

vi.mock('expo-server-sdk', () => ({
    Expo: class {
        static isExpoPushToken = isExpoPushTokenMock;
        chunkPushNotifications(messages: unknown[]) {
            return chunkMock(messages);
        }
        sendPushNotificationsAsync(chunk: unknown[]) {
            return sendMock(chunk);
        }
    },
}));

vi.mock('../src/lib/supabaseAdmin', () => ({ supabaseAdmin: { from: fromMock, rpc: rpcMock } }));

import { checkDueCommitments } from '../src/services/push.service';

const makeDueAt = () => new Date(Date.now() + 4 * 60 * 1000).toISOString();

let commitments: any[];
let sentKeys: string[];
let answers: Array<{ proposal_id: string; participant_user_id: string; status: string }>;

/** Every query chain ends in the rows of its table. */
function configureDatabase(dueAt: string) {
    commitments = [{
        id: 'commitment-1', title: 'Comprar leche', type: 'task', owner_user_id: 'user-1', assigned_to_user_id: null,
        proposal_id: null, due_at: dueAt, created_at: '2026-01-01T00:00:00.000Z',
    }];
    sentKeys = [];
    answers = [];
    fromMock.mockImplementation((table: string) => {
        let statuses: string[] | null = null;
        const rows = () => ({
            profiles: ['user-1', 'user-2'].map((id) => ({ id, full_name: 'Ana Soto', timezone: null, expo_push_token: `ExponentPushToken[${id}]` })),
            commitments,
            commitment_proposal_responses: answers.filter((a) => !statuses || statuses.includes(a.status)),
            notification_delivery_ledger: sentKeys.map((delivery_key) => ({ delivery_key })),
        } as Record<string, any[]>)[table] ?? [];
        const query: any = { then: (resolve: any) => resolve({ data: rows(), error: null }) };
        for (const step of ['select', 'in', 'is', 'eq', 'gte', 'lte']) query[step] = vi.fn((column: string, value: any) => {
            if (column === 'status' && table === 'commitment_proposal_responses') statuses = [value].flat();
            return query;
        });
        return query;
    });
}

describe('push delivery outcome persistence', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        chunkMock.mockImplementation((messages: unknown[]) => [messages]);
        rpcMock.mockImplementation(async (name: string) => {
            if (name === 'claim_notification_delivery') return { data: true, error: null };
            return { data: true, error: null };
        });
    });

    it('completes a delivery only when Expo returns an ok ticket', async () => {
        configureDatabase(makeDueAt());
        sendMock.mockResolvedValue([{ status: 'ok', id: 'expo-ticket-1' }]);

        await checkDueCommitments();

        expect(rpcMock).toHaveBeenCalledWith('complete_notification_delivery', expect.objectContaining({
            p_delivery_key: expect.stringContaining('ping-notification:'),
            p_provider: 'expo',
            p_provider_message_id: 'expo-ticket-1',
        }));
        expect(rpcMock).not.toHaveBeenCalledWith('fail_notification_delivery', expect.anything());
    });

    it('records a provider rejection as failed and never as sent', async () => {
        configureDatabase(makeDueAt());
        sendMock.mockResolvedValue([{
            status: 'error',
            message: 'The notification could not be delivered',
            details: { error: 'DeviceNotRegistered' },
        }]);

        await checkDueCommitments();

        expect(rpcMock).toHaveBeenCalledWith('fail_notification_delivery', expect.objectContaining({
            p_delivery_key: expect.stringContaining('ping-notification:'),
            p_error: expect.stringContaining('expo:DeviceNotRegistered'),
        }));
        expect(rpcMock).not.toHaveBeenCalledWith('complete_notification_delivery', expect.anything());
    });

    it('a reminder already sent is not even tried again', async () => {
        configureDatabase(makeDueAt());
        sendMock.mockResolvedValue([{ status: 'ok', id: 't' }]);
        await checkDueCommitments();
        sentKeys = [rpcMock.mock.calls.find(([name]) => name === 'claim_notification_delivery')![1].p_delivery_key];
        rpcMock.mockClear();
        sendMock.mockClear();

        await checkDueCommitments();

        expect(rpcMock).not.toHaveBeenCalled();
        expect(sendMock).not.toHaveBeenCalled();
    });

    it('goes to the person who has to do it', async () => {
        configureDatabase(makeDueAt());
        commitments[0].assigned_to_user_id = 'user-2';
        sendMock.mockResolvedValue([{ status: 'ok', id: 't' }]);

        await checkDueCommitments();

        expect(sendMock.mock.calls[0][0]).toMatchObject([{ to: 'ExponentPushToken[user-2]', priority: 'high' }]);
    });

    it('a meeting reminds also whoever proposed the date that was agreed', async () => {
        configureDatabase(makeDueAt());
        Object.assign(commitments[0], { type: 'meeting', proposal_id: 'p1' });
        answers = [
            { proposal_id: 'p1', participant_user_id: 'user-1', status: 'approved' },
            { proposal_id: 'p1', participant_user_id: 'user-2', status: 'counter_proposed' },
        ];
        sendMock.mockResolvedValue([{ status: 'ok', id: 't' }, { status: 'ok', id: 't2' }]);

        await checkDueCommitments();

        expect(sendMock.mock.calls[0][0].map((m: any) => m.to)).toEqual(['ExponentPushToken[user-1]', 'ExponentPushToken[user-2]']);
    });

    it('one that cannot be claimed does not hold back the rest', async () => {
        configureDatabase(makeDueAt());
        commitments.push({ ...commitments[0], id: 'commitment-2' });
        rpcMock.mockResolvedValueOnce({ data: null, error: new Error('busy') });
        sendMock.mockResolvedValue([{ status: 'ok', id: 't' }]);

        await checkDueCommitments();

        expect(sendMock.mock.calls[0][0]).toHaveLength(1);
        expect(sendMock.mock.calls[0][0][0].data.commitmentId).toBe('commitment-2');
    });
});
