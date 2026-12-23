import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepTrying } from '../src/utils/keepTrying';

describe('registering this phone for notices', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('without internet it is tried again on its own, until it is done', async () => {
        const attempt = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true);
        const task = keepTrying(attempt, 1000);
        await task.again();
        await vi.advanceTimersByTimeAsync(1000);
        expect(attempt).toHaveBeenCalledTimes(2);
        await task.again();
        await vi.advanceTimersByTimeAsync(5000);
        expect(attempt).toHaveBeenCalledTimes(2);
    });

    it('without permission it waits for the person to come back, and asks only the first time', async () => {
        const attempt = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
        const task = keepTrying(attempt, 1000);
        await task.again();
        await vi.advanceTimersByTimeAsync(5000);
        expect(attempt).toHaveBeenCalledTimes(1);
        await task.again();
        expect(attempt.mock.calls).toEqual([[true], [false]]);
    });

    it('never runs twice at once, nor after the person leaves', async () => {
        let fail: (e: Error) => void = () => undefined;
        const attempt = vi.fn(() => new Promise<boolean>((_, reject) => { fail = reject; }));
        const task = keepTrying(attempt, 1000);
        const running = task.again();
        void task.again();
        expect(attempt).toHaveBeenCalledTimes(1);
        task.stop();
        fail(new Error('offline'));
        await running;
        await vi.advanceTimersByTimeAsync(5000);
        expect(attempt).toHaveBeenCalledTimes(1);
    });
});
