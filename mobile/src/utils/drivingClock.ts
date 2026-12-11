// Timers for driving mode that keep running with the screen locked.
// Android pauses the app's own setTimeout while its screen sleeps, so each timer
// is also handed to the phone (the driving service keeps it awake). Whichever
// fires first runs the callback, once. Apps without that native clock (before
// the build that adds it) just use setTimeout, as before.

export type ClockNative = {
    hasTimers(): boolean;
    startTimer(id: string, ms: number): boolean;
    clearTimer(id: string): void;
    on(event: 'onDrivingTimer', listener: (body: any) => void): () => void;
};

export type ClockHandle = { id: string };

export function createDrivingClock(native: ClockNative) {
    const pending = new Map<string, { run: () => void; js: ReturnType<typeof setTimeout> }>();
    let counter = 0;
    let off: (() => void) | null = null;

    function fire(id: string): void {
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        clearTimeout(entry.js);
        native.clearTimer(id);
        entry.run();
    }

    function later(run: () => void, ms: number): ClockHandle {
        counter += 1;
        const id = `dt-${Date.now().toString(36)}-${counter}`;
        const js = setTimeout(() => fire(id), ms);
        pending.set(id, { run, js });
        if (native.hasTimers()) {
            if (!off) off = native.on('onDrivingTimer', (body) => { if (typeof body?.id === 'string') fire(body.id); });
            native.startTimer(id, ms);
        }
        return { id };
    }

    function cancel(handle: ClockHandle | null | undefined): void {
        if (!handle) return;
        const entry = pending.get(handle.id);
        if (!entry) return;
        pending.delete(handle.id);
        clearTimeout(entry.js);
        native.clearTimer(handle.id);
    }

    /** Runs again and again until cancelled. */
    function every(run: () => void, ms: number): { cancel(): void } {
        let current: ClockHandle | null = null;
        let stopped = false;
        const tick = () => {
            if (stopped) return;
            current = later(tick, ms);
            run();
        };
        current = later(tick, ms);
        return { cancel() { stopped = true; cancel(current); } };
    }

    const sleep = (ms: number) => new Promise<void>((resolve) => { later(resolve, ms); });

    return { later, cancel, every, sleep, pendingCount: () => pending.size };
}
