import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCOUNT_QUEUE_KEY, clearOfflineMessageQueue } from '../src/utils/offlineQueueStorage';
import { OFFLINE_QUEUE_KEY } from '../src/utils/synchronization';

const { removeItem } = vi.hoisted(() => ({
    removeItem: vi.fn(),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
    default: { removeItem },
}));

describe('offline queue storage', () => {
    beforeEach(() => {
        removeItem.mockReset();
        removeItem.mockResolvedValue(undefined);
    });

    it('removes the complete queue when the authenticated session ends', async () => {
        await clearOfflineMessageQueue();
        expect(removeItem).toHaveBeenCalledTimes(2);
        expect(removeItem).toHaveBeenCalledWith(OFFLINE_QUEUE_KEY);
        expect(removeItem).toHaveBeenCalledWith(ACCOUNT_QUEUE_KEY);
    });
});
