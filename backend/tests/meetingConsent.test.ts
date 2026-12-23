import { beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny table store: just what these functions ask of the database.
const { db } = vi.hoisted(() => ({ db: {} as Record<string, any[]> }));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            const filters: Array<(row: any) => boolean> = [];
            let action: 'select' | 'update' = 'select';
            let patch: any = null; let one = false; let newest = false;
            const query: any = {
                select: () => query, limit: () => query, gte: () => query,
                order: () => { newest = true; return query; },
                eq: (k: string, v: any) => { filters.push((r) => r[k] === v); return query; },
                neq: (k: string, v: any) => { filters.push((r) => r[k] !== v); return query; },
                is: (k: string, v: any) => { filters.push((r) => (r[k] ?? null) === v); return query; },
                in: (k: string, v: any[]) => { filters.push((r) => v.includes(r[k])); return query; },
                maybeSingle: () => { one = true; return query; },
                single: () => { one = true; return query; },
                update: (value: any) => { action = 'update'; patch = value; return query; },
                insert: (value: any) => {
                    const row = { id: `call-${db[table].length + 1}`, ...value };
                    db[table].push(row); filters.push((r) => r === row); return query;
                },
                upsert: (value: any) => {
                    const old = db[table].find((r) => r.call_id === value.call_id && r.user_id === value.user_id);
                    if (old) Object.assign(old, value); else db[table].push({ ...value });
                    return Promise.resolve({ error: null });
                },
                then: (ok: any, bad: any) => {
                    let rows = db[table].filter((r) => filters.every((f) => f(r)));
                    if (action === 'update') rows.forEach((r) => Object.assign(r, patch));
                    if (newest) rows = [...rows].reverse();
                    return Promise.resolve({ data: one ? rows[0] ?? null : rows, error: null }).then(ok, bad);
                },
            };
            return query;
        },
    },
}));
vi.mock('../src/utils/authz', () => ({ assertConversationParticipant: vi.fn(), assertCallConversationParticipant: vi.fn() }));

import { consentToMeetingRecording, declineMeetingRecording, requestMeetingRecording } from '../src/services/meetings/meetingRecording.service';

describe('nobody is recorded with an old «sí»', () => {
    beforeEach(() => {
        Object.assign(db, {
            app_settings: [{ id: true, meeting_summaries_enabled: true }],
            app_installs: [], profiles: [], meeting_jobs: [], call_recording_consents: [],
            conversation_participants: [{ conversation_id: 'c', user_id: 'ana' }, { conversation_id: 'c', user_id: 'beto' }],
            calls: [{ id: 'call-1', conversation_id: 'c' }],
        });
    });

    it('asks the other person again after a request that did not go through', async () => {
        expect((await requestMeetingRecording('ana', 'c')).allConsented).toBe(false);
        expect((await consentToMeetingRecording('beto', 'call-1')).allConsented).toBe(true);
        await declineMeetingRecording('ana', 'call-1');
        expect(await requestMeetingRecording('ana', 'c')).toMatchObject({ callId: 'call-1', consented: 1, allConsented: false });
    });

    it('a second recording in the same call gets its own summary and its own permission', async () => {
        await requestMeetingRecording('ana', 'c');
        await consentToMeetingRecording('beto', 'call-1');
        db.meeting_jobs.push({ id: 'job', call_id: 'call-1' });
        expect(await requestMeetingRecording('ana', 'c')).toMatchObject({ callId: 'call-2', allConsented: false });
        expect((await consentToMeetingRecording('beto', 'call-2')).allConsented).toBe(true);
    });
});
