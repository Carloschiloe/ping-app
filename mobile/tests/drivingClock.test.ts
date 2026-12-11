import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { createDrivingClock, type ClockNative } from '../src/utils/drivingClock';

// A fake phone: its timers fire only when the test says so, like the native
// clock firing while the app's own timers are frozen by the locked screen.
function fakePhone(withTimers = true) {
    const started = new Map<string, number>();
    let listener: ((body: any) => void) | null = null;
    const native: ClockNative = {
        hasTimers: () => withTimers,
        startTimer: (id, ms) => { started.set(id, ms); return true; },
        clearTimer: (id) => { started.delete(id); },
        on: (_event, l) => { listener = l; return () => { listener = null; }; },
    };
    const fireAll = () => { for (const id of [...started.keys()]) { started.delete(id); listener?.({ id }); } };
    return { native, started, fireAll };
}

describe('driving clock: waits that keep going with the screen locked', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('the phone clock runs the wait even when the app timers are frozen', () => {
        const phone = fakePhone();
        const clock = createDrivingClock(phone.native);
        const run = vi.fn();
        clock.later(run, 2500);
        expect(phone.started.size).toBe(1);
        phone.fireAll(); // the app's own timer never fired
        expect(run).toHaveBeenCalledTimes(1);
    });

    it('runs only once when both clocks fire', () => {
        const phone = fakePhone();
        const clock = createDrivingClock(phone.native);
        const run = vi.fn();
        clock.later(run, 1000);
        vi.advanceTimersByTime(1000);
        phone.fireAll();
        expect(run).toHaveBeenCalledTimes(1);
        expect(phone.started.size).toBe(0);
    });

    it('a cancelled wait never runs, on either clock', () => {
        const phone = fakePhone();
        const clock = createDrivingClock(phone.native);
        const run = vi.fn();
        const handle = clock.later(run, 1000);
        clock.cancel(handle);
        phone.fireAll();
        vi.advanceTimersByTime(5000);
        expect(run).not.toHaveBeenCalled();
        expect(clock.pendingCount()).toBe(0);
    });

    it('checks for messages again and again until stopped', () => {
        const phone = fakePhone();
        const clock = createDrivingClock(phone.native);
        const check = vi.fn();
        const repeat = clock.every(check, 15000);
        phone.fireAll();
        phone.fireAll();
        phone.fireAll();
        expect(check).toHaveBeenCalledTimes(3);
        repeat.cancel();
        phone.fireAll();
        vi.advanceTimersByTime(60000);
        expect(check).toHaveBeenCalledTimes(3);
    });

    it('an app without the phone clock still works with its own timers', () => {
        const phone = fakePhone(false);
        const clock = createDrivingClock(phone.native);
        const run = vi.fn();
        clock.later(run, 500);
        expect(phone.started.size).toBe(0);
        vi.advanceTimersByTime(500);
        expect(run).toHaveBeenCalledTimes(1);
    });
});
