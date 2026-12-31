/** How long a queue keeps being looked at closely after its last job. Longer than the longest wait before a retry. */
export const QUEUE_ACTIVE_MS = 20 * 60_000;
/** How often an empty, quiet queue is looked at, in case something got there without a wake-up. */
export const QUEUE_IDLE_MS = 5 * 60_000;

/**
 * When a queue is worth asking the database about. New jobs wake their worker
 * at once, so an empty queue does not need a question every few seconds, day
 * and night: those questions alone used up the database's monthly log quota.
 */
export class QueuePace {
    private activeUntil: number;
    private lastLook = Number.NEGATIVE_INFINITY;

    constructor(private readonly now: () => number = Date.now) {
        // A restart may have left jobs halfway.
        this.activeUntil = this.now() + QUEUE_ACTIVE_MS;
    }

    /** There is, or there was just now, something to do. */
    busy(): void {
        this.activeUntil = this.now() + QUEUE_ACTIVE_MS;
    }

    /** True when it is time to look; counts as having looked. */
    due(): boolean {
        const now = this.now();
        if (now >= this.activeUntil && now - this.lastLook < QUEUE_IDLE_MS) return false;
        this.lastLook = now;
        return true;
    }
}
