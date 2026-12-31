import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const { disk, post } = vi.hoisted(() => ({ disk: new Map<string, string>(), post: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({
    default: {
        getItem: async (k: string) => disk.get(k) ?? null,
        setItem: async (k: string, v: string) => { disk.set(k, v); },
        removeItem: async (k: string) => { disk.delete(k); },
    },
}));
vi.mock('../src/api/client', () => {
    class ApiError extends Error { constructor(message: string, public status: number | null) { super(message); } }
    return { ApiError, apiClient: { post } };
});
vi.mock('../src/lib/privateFiles', () => ({ uploadPrivateMessageAttachment: vi.fn() }));

import { ApiError } from '../src/api/client';
import { clearOfflineMessageQueue, enqueueOfflineMessage, offlineSnapshot, openOfflineQueue } from '../src/utils/offlineQueueStorage';
import { sendPendingMessage } from '../src/utils/pendingMessageSender';

const message = (over = {}) => ({
    id: 'offline-1', conversationId: 'c1', userId: 'ana', text: 'hola', clientMessageId: 'm1', ...over,
});

describe('a message that could not be sent stays with the person', () => {
    beforeEach(async () => { await clearOfflineMessageQueue(); disk.clear(); post.mockReset(); });

    it('keeps it for whoever wrote it, with the reason, even with its chat closed', () => {
        openOfflineQueue('ana');
        expect(enqueueOfflineMessage(message({ state: 'rejected', lastError: 'no' }))).toBe(true);
        expect(offlineSnapshot('ana')).toMatchObject([{ text: 'hola', state: 'rejected', lastError: 'no', userId: 'ana' }]);
    });

    it('never leaves it in another account', () => {
        openOfflineQueue('beto');
        expect(enqueueOfflineMessage(message())).toBe(false);
        expect(offlineSnapshot('beto')).toEqual([]);
    });

    it('says so when a message cannot be kept on the phone', () => {
        openOfflineQueue('ana');
        expect(enqueueOfflineMessage(message({ text: 'https://x.cl/a?token=abc' }))).toBe(false);
    });

    it('a server failure is tried again; a refusal waits for the person', async () => {
        const waiting: any = message();
        post.mockRejectedValueOnce(new (ApiError as any)('caído', 502));
        expect((await sendPendingMessage(waiting)).state).toBe('result_unknown');
        post.mockRejectedValueOnce(new (ApiError as any)('bloqueado', 403));
        expect((await sendPendingMessage(waiting)).state).toBe('rejected');
        post.mockResolvedValueOnce({ message: { id: 's1' } });
        expect(await sendPendingMessage(waiting)).toEqual({ state: 'confirmed', message: { id: 's1' } });
        expect(post.mock.calls[2][1].client_message_id).toBe('m1');
        expect(post.mock.calls[2][3]).toEqual({ expectedUserId: 'ana' });
    });

    it('one sender for the whole app, and failures caught on the promise itself', () => {
        const read = (file: string) => readFileSync(join(__dirname, '../src', file), 'utf8');
        expect(read('navigation/index.tsx')).toContain('placeSentMessage(queryClient, waiting.conversationId, result.message)');
        expect(read('hooks/useChatMessages.ts')).toContain('useOfflineSync();');
        expect(read('hooks/useChatMessages.ts')).toContain('sendNow(dataWithTemporalContext).catch(');
    });
});
