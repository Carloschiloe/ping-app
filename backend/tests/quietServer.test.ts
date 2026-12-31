import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server } from 'http';
import { QUEUE_ACTIVE_MS, QUEUE_IDLE_MS, QueuePace } from '../src/utils/queuePace';

// With nobody using Vorian, the server must hardly touch the database.
const db = vi.hoisted(() => ({ reads: 0, error: null as unknown }));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: () => ({ select: () => ({ limit: async () => { db.reads += 1; return { data: [], error: db.error }; } }) }),
    },
}));

const looksIn = (pace: QueuePace, clock: { now: number }, ms: number) => {
    let looks = 0;
    for (const end = clock.now + ms; clock.now < end; clock.now += 30_000) if (pace.due()) looks += 1;
    return looks;
};

describe('how often a queue is looked at', () => {
    it('is every 30 seconds after a job and every 5 minutes once quiet', () => {
        const clock = { now: 0 };
        const pace = new QueuePace(() => clock.now);
        expect(looksIn(pace, clock, QUEUE_ACTIVE_MS)).toBe(40);
        expect(looksIn(pace, clock, 60 * 60_000)).toBeLessThanOrEqual(12);
        pace.busy();
        expect(looksIn(pace, clock, 5 * 60_000)).toBe(10);
    });

    it('stays close for longer than the longest wait before a retry (10 minutes)', () => {
        expect(QUEUE_ACTIVE_MS).toBeGreaterThan(10 * 60_000);
        expect(QUEUE_IDLE_MS).toBeLessThanOrEqual(5 * 60_000);
    });
});

describe('the health check', () => {
    let server: Server;
    let url: string;
    beforeAll(async () => {
        const { app } = await import('../src/app');
        await new Promise<void>((resolve) => { server = app.listen(0, () => resolve()); });
        url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/health`;
    }, 30_000);
    afterAll(async () => { await new Promise<void>((resolve) => server.close(() => resolve())); });
    beforeEach(() => { db.reads = 0; });

    it('tells of a failed database every time, then reads it once for many questions', async () => {
        db.error = new Error('down');
        expect((await fetch(url)).status).toBe(500);
        expect((await fetch(url)).status).toBe(500);
        expect(db.reads).toBe(2);
        db.error = null;
        for (let i = 0; i < 12; i += 1) expect((await fetch(url)).status).toBe(200);
        expect(db.reads).toBe(3);
    });
});
