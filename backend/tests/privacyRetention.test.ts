import { beforeEach, describe, expect, it, vi } from 'vitest';

// Runs against a small database in memory that really filters, so a wrong
// condition here would erase the wrong thing.

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, removed: [] as string[], fail: '' }));

vi.mock('../src/lib/supabaseAdmin', () => {
    const query = (table: string) => {
        const tests: Array<(row: Row) => boolean> = [];
        let patch: Row | null = null; let erase = false; let max = Infinity;
        const run = () => {
            if (db.fail === table || (db.fail === `${table}:write` && (patch || erase))) return { data: null, error: { message: 'down' } };
            const rows = (db.tables[table] ||= []).filter((row) => tests.every((t) => t(row))).slice(0, max);
            if (patch) rows.forEach((row) => Object.assign(row, patch));
            if (erase) db.tables[table] = db.tables[table].filter((row) => !rows.includes(row));
            return { data: structuredClone(rows), error: null };
        };
        const chain: any = {
            select: () => chain, order: () => chain,
            update: (value: Row) => { patch = value; return chain; },
            delete: () => { erase = true; return chain; },
            limit: (n: number) => { max = n; return chain; },
            eq: (c: string, v: any) => { tests.push((r) => r[c] === v); return chain; },
            in: (c: string, v: any[]) => { tests.push((r) => v.includes(r[c])); return chain; },
            is: (c: string, v: any) => { tests.push((r) => (r[c] ?? null) === v); return chain; },
            not: (c: string, _op: string, v: any) => { tests.push((r) => (r[c] ?? null) !== v); return chain; },
            lte: (c: string, v: string) => { tests.push((r) => r[c] != null && r[c] <= v); return chain; },
            gte: (c: string, v: string) => { tests.push((r) => r[c] != null && r[c] >= v); return chain; },
            maybeSingle: async () => { const r = run(); return { data: r.data?.[0] ?? null, error: r.error }; },
            then: (ok: any, no: any) => Promise.resolve(run()).then(ok, no),
        };
        return chain;
    };
    return { supabaseAdmin: { from: query, storage: { from: () => ({ remove: async (paths: string[]) => { db.removed.push(...paths); return { error: null }; } }) } } };
});

import { eraseLeftoverAudio, eraseOldTranscripts, runPrivacyRetention } from '../src/services/privacyRetention.service';
import { forgetUserFact, listUserFacts } from '../src/services/memoryFacts.service';

const NOW = Date.parse('2027-04-01T12:00:00.000Z');
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const call = (id: string, extra: Row = {}): Row => ({
    id, transcript: 'todo lo que dijeron', summary: 'Resumen', created_at: daysAgo(10), transcript_delete_after: daysAgo(-80),
    analysis: { summary: 'Resumen', decisions: ['Pagar'], delivered: ['ana'], commitments: [{ task: 'Pagar', quote: 'yo pago el viernes' }] }, ...extra,
});
const fact = (id: string, text: string, extra: Row = {}): Row => ({
    id, owner_user_id: 'ana', predicate: 'user_requested_memory', status: 'active', canonical_text: text, object_value: text, observed_at: daysAgo(1), ...extra,
});
const permission = (id: string, text: string, extra: Row = {}): Row => ({
    id, actor_user_id: 'ana', objective_type: 'remember_fact',
    frozen_steps: [{ stepId: 's1', arguments: { factContent: text }, summary: `Recordar: «${text}»` }], ...extra,
});

beforeEach(() => { db.tables = {}; db.removed = []; db.fail = ''; });

describe('the text of a call', () => {
    it('goes at 90 days with its quotes; the summary and what was agreed stay', async () => {
        db.tables.calls = [call('due', { transcript_delete_after: daysAgo(0) }), call('recent')];
        expect(await eraseOldTranscripts(NOW)).toBe(1);
        const [due, recent] = db.tables.calls;
        expect(due.transcript).toBeNull();
        expect(due.summary).toBe('Resumen');
        expect(due.analysis).toEqual({ summary: 'Resumen', decisions: ['Pagar'], delivered: ['ana'], commitments: [{ task: 'Pagar', quote: null }] });
        expect(recent).toEqual(call('recent'));
        expect(await eraseOldTranscripts(NOW)).toBe(0);
    });

    it('without an erasing date, counts from the day of the call', async () => {
        db.tables.calls = [
            call('old', { transcript_delete_after: null, created_at: daysAgo(91), analysis: null }),
            call('young', { transcript_delete_after: null, created_at: daysAgo(89) }),
        ];
        expect(await eraseOldTranscripts(NOW)).toBe(1);
        expect(db.tables.calls.map((c) => c.transcript)).toEqual([null, 'todo lo que dijeron']);
    });

    it('erases them all, however many there are', async () => {
        db.tables.calls = Array.from({ length: 250 }, (_, i) => call(`c${i}`, { transcript_delete_after: daysAgo(1) }));
        expect(await eraseOldTranscripts(NOW)).toBe(250);
    });

    it('tries again the audio of finished calls, never of one still to be summarised', async () => {
        const job = (status: string, path: string, days = 1) => ({ status, updated_at: daysAgo(days), tracks: { ana: { path } } });
        db.tables.meeting_jobs = [job('processed', 'a'), job('failed', 'b'), job('pending', 'c'), job('processing', 'd'), job('processed', 'e', 30)];
        await eraseLeftoverAudio(NOW);
        expect(db.removed).toEqual(['a', 'b']);
    });
});

describe('«olvida eso»', () => {
    it('erases the fact and the copy kept with the permission, and nothing else', async () => {
        db.tables.memory_records = [fact('f1', 'Mi jefe es Pedro'), fact('f2', 'Soy alérgico al maní')];
        db.tables.agent_authorizations = [permission('p1', 'Mi jefe es Pedro'), permission('p2', 'Soy alérgico al maní'), permission('p3', 'Mi jefe es Pedro', { actor_user_id: 'beto' })];
        expect(await forgetUserFact('ana', 'f1')).toBe(true);
        expect(db.tables.memory_records.map((f) => f.id)).toEqual(['f2']);
        expect(db.tables.agent_authorizations[0].frozen_steps).toEqual([{ stepId: 's1', arguments: { factContent: '' }, summary: 'Recordar: «»' }]);
        expect(db.tables.agent_authorizations.slice(1)).toEqual([permission('p2', 'Soy alérgico al maní'), permission('p3', 'Mi jefe es Pedro', { actor_user_id: 'beto' })]);
        expect(await forgetUserFact('ana', 'f1')).toBe(false);
    });

    it('a very short fact does not eat pieces of the rest', async () => {
        db.tables.memory_records = [fact('f1', 's')];
        db.tables.agent_authorizations = [permission('p1', 'mis llaves')];
        await forgetUserFact('ana', 'f1');
        expect(db.tables.agent_authorizations[0]).toEqual(permission('p1', 'mis llaves'));
    });

    it('never someone else\'s, nor what Vorian noted on its own', async () => {
        db.tables.memory_records = [fact('f1', 'x', { owner_user_id: 'beto' }), fact('f2', 'y', { predicate: 'commitment_status' })];
        expect(await forgetUserFact('ana', 'f1')).toBe(false);
        expect(await forgetUserFact('ana', 'f2')).toBe(false);
        expect(db.tables.memory_records).toHaveLength(2);
    });

    it('if a copy cannot be erased, the fact is still listed to try again', async () => {
        db.tables.memory_records = [fact('f1', 'Mi jefe es Pedro')];
        db.tables.agent_authorizations = [permission('p1', 'Mi jefe es Pedro')];
        db.fail = 'agent_authorizations:write';
        await expect(forgetUserFact('ana', 'f1')).rejects.toThrow();
        expect(await listUserFacts('ana')).toHaveLength(1);
    });

    it('a fact hidden by a newer one is seen again and can be forgotten', async () => {
        db.tables.memory_records = [fact('f1', 'Mi jefe es Pedro', { status: 'superseded' }), fact('f2', 'Soy alérgico al maní')];
        expect((await listUserFacts('ana')).map((f) => f.id)).toEqual(['f1', 'f2']);
        expect(await forgetUserFact('ana', 'f1')).toBe(true);
    });
});

describe('the regular pass', () => {
    it('erases what was forgotten before, and one step that fails does not stop the others', async () => {
        const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        db.fail = 'calls';
        db.tables.memory_records = [
            fact('gone', 'Mi clave secreta', { status: 'deleted' }), fact('kept', 'Soy alérgico al maní'),
            fact('hidden', 'Mi jefe es Pedro', { status: 'superseded' }), fact('other', 'z', { status: 'deleted', predicate: 'commitment_status' }),
        ];
        db.tables.agent_authorizations = [permission('p1', 'Mi clave secreta')];
        await runPrivacyRetention();
        expect(db.tables.memory_records.map((f) => f.id)).toEqual(['kept', 'hidden', 'other']);
        expect(JSON.stringify(db.tables.agent_authorizations)).not.toContain('Mi clave secreta');
        expect(JSON.stringify(errors.mock.calls)).toContain('transcripts');
        expect(JSON.stringify(errors.mock.calls)).not.toContain('Mi clave');
        errors.mockRestore();
    });
});
