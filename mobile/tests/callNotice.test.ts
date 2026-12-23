import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOnce, noticeAction } from '../src/utils/callNotice';
import { leaveActiveCall, setActiveCall } from '../src/utils/activeCall';

const now = Date.parse('2026-12-22T12:00:00Z');
const call = { type: 'incoming_call', conversationId: 'c1', callId: 'k1' };

describe('touching a notice', () => {
    it('a fresh call rings, and its buttons answer or reject it', () => {
        expect(noticeAction(call, 'expo.modules.notifications.actions.DEFAULT', now - 5_000, now)).toEqual({ do: 'ring' });
        expect(noticeAction(call, 'accept', now - 5_000, now)).toEqual({ do: 'accept' });
        expect(noticeAction(call, 'reject', now - 5_000, now)).toEqual({ do: 'reject' });
    });

    it('an old call does not ring for nobody: it opens its chat', () => {
        expect(noticeAction(call, 'accept', now - 10 * 60_000, now)).toEqual({ do: 'chat', conversationId: 'c1' });
        expect(noticeAction(call, 'reject', now - 10 * 60_000, now)).toEqual({ do: 'nothing' });
        // The date in seconds, as iOS has sent it.
        expect(noticeAction(call, undefined, now / 1000 - 5, now)).toEqual({ do: 'ring' });
    });

    it('a message or a commitment opens where it belongs', () => {
        expect(noticeAction({ conversationId: 'c2' }, undefined, now, now)).toEqual({ do: 'chat', conversationId: 'c2' });
        expect(noticeAction({ type: 'commitment_resolved', commitmentId: 'x', conversationId: 'c2' }, undefined, now, now)).toEqual({ do: 'chat', conversationId: 'c2' });
        expect(noticeAction({ commitmentId: 'x' }, undefined, now, now)).toEqual({ do: 'commitments' });
        expect(noticeAction({ type: 'ping_assistant', kind: 'daily_summary' }, undefined, now, now)).toEqual({ do: 'assistant' });
        expect(noticeAction(null, undefined, now, now)).toEqual({ do: 'nothing' });
    });

    it('is attended once', () => {
        const once = createOnce();
        expect([once('a'), once('a'), once('b')]).toEqual([true, false, true]);
    });
});

describe('one call at a time', () => {
    afterEach(() => vi.useRealTimers());

    it('leaves the current call before entering another, and forgets it once closed', async () => {
        const leave = vi.fn(async () => undefined);
        const release = setActiveCall(leave);
        await leaveActiveCall();
        expect(leave).toHaveBeenCalledTimes(1);
        release();
        await leaveActiveCall();
        expect(leave).toHaveBeenCalledTimes(1);
    });

    it('does not hold the new call back if the old one takes too long to close', async () => {
        vi.useFakeTimers();
        const release = setActiveCall(() => new Promise<void>(() => undefined));
        const done = vi.fn();
        void leaveActiveCall(8_000).then(done);
        await vi.advanceTimersByTimeAsync(8_001);
        expect(done).toHaveBeenCalled();
        release();
    });
});
