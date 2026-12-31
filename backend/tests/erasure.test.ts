import { beforeEach, describe, expect, it, vi } from 'vitest';

// Against a small database in memory that really filters: a wrong condition
// here would erase what someone wants to keep.
type Row = Record<string, any>;
const db = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, removed: [] as string[], fail: '', reads: {} as Record<string, number> }));

vi.mock('../src/lib/supabaseAdmin', () => {
    const value = (row: Row, column: string) => {
        if (column === 'metadata->>erased') return row.metadata?.erased ?? null;
        if (column === 'conversations.conversation_type') return db.tables.conversations.find((c) => c.id === row.conversation_id)?.conversation_type;
        return row[column] ?? null;
    };
    const query = (table: string) => {
        const tests: Array<(row: Row) => boolean> = [];
        let patch: Row | null = null; let erase = false; let max = Infinity; let skip = 0; let order: string[] = [];
        const add = (test: (row: Row) => boolean) => { tests.push(test); return chain; };
        const run = () => {
            if (db.fail === table) return { data: null, error: { message: 'down' } };
            if (!patch && !erase) db.reads[table] = (db.reads[table] || 0) + 1;
            let rows = (db.tables[table] ||= []).filter((row) => tests.every((t) => t(row)));
            for (const column of [...order].reverse()) rows = [...rows].sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0));
            rows = rows.slice(skip, skip + max);
            if (patch) rows.forEach((row) => Object.assign(row, patch));
            if (erase) db.tables[table] = db.tables[table].filter((row) => !rows.includes(row));
            return { data: structuredClone(rows), error: null };
        };
        const chain: any = {
            select: () => chain,
            update: (v: Row) => { patch = v; return chain; },
            delete: () => { erase = true; return chain; },
            order: (c: string) => { order.push(c); return chain; },
            limit: (n: number) => { max = n; return chain; },
            range: (a: number, b: number) => { skip = a; max = b - a + 1; return chain; },
            eq: (c: string, v: any) => add((r) => value(r, c) === v),
            neq: (c: string, v: any) => add((r) => value(r, c) !== v),
            in: (c: string, v: any[]) => add((r) => v.includes(value(r, c))),
            is: (c: string, v: any) => add((r) => value(r, c) === v),
            not: (c: string, op: string, v: any) => add((r) => (op === 'in' ? !String(v).slice(1, -1).split(',').includes(value(r, c)) : value(r, c) !== v)),
            gt: (c: string, v: string) => add((r) => value(r, c) !== null && value(r, c) > v),
            gte: (c: string, v: string) => add((r) => value(r, c) !== null && value(r, c) >= v),
            lte: (c: string, v: string) => add((r) => value(r, c) !== null && value(r, c) <= v),
            then: (ok: any, no: any) => Promise.resolve(run()).then(ok, no),
        };
        return chain;
    };
    return { supabaseAdmin: { from: query, storage: { from: () => ({ remove: async (paths: string[]) => {
        if (db.fail === 'storage') return { error: { message: 'down' } };
        db.removed.push(...paths); return { error: null };
    } }) } } };
});

import { eraseDeletedMessages, eraseOldReports, erasePrivateNotes, eraseUnsentFiles, ERASED_TITLE } from '../src/services/erasure.service';
import { productionInitiativeDeps } from '../src/services/assistant/assistantInitiative.service';

const NOW = Date.parse('2027-04-01T12:00:00.000Z');
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const message = (id: string, extra: Row = {}): Row => ({
    id, conversation_id: 'c1', sender_id: 'ana', content: `texto ${id}`, text: `texto ${id}`, meta: { a: 1 }, metadata: { b: 2 }, deleted_at: null, ...extra,
});
const file = (id: string, message_id: string | null, extra: Row = {}): Row => ({
    id, message_id, bucket: 'chat-media', object_path: `${id}.jpg`, original_filename: 'cédula.jpg', metadata: {}, context_conversation_id: 'c1', created_by_user_id: 'ana',
    lifecycle_status: 'attached', ...extra,
});

beforeEach(() => { db.tables = {}; db.removed = []; db.fail = ''; db.reads = {}; });

describe('a deleted message', () => {
    it('loses its words, its file and what was heard in it; the others stay whole', async () => {
        db.tables.messages = [message('gone', { deleted_at: ago(1) }), message('kept')];
        db.tables.attachments = [file('f1', 'gone', { lifecycle_status: 'tombstoned' }), file('f2', 'kept')];
        db.tables.audio_transcriptions = [{ id: 't1', attachment_id: 'f1' }, { id: 't2', attachment_id: 'f2' }];
        db.tables.conversations = [{ id: 'c1', last_message_id: 'gone', last_message_text: 'texto gone' }, { id: 'c2', last_message_id: 'kept', last_message_text: 'texto kept' }];

        expect(await eraseDeletedMessages(NOW)).toBe(1);

        expect(JSON.stringify(db.tables.messages[0])).not.toContain('texto');
        expect(db.tables.messages[0].deleted_at).toBe(ago(1));
        expect(db.tables.messages[1]).toEqual(message('kept'));
        expect(db.removed).toEqual(['f1.jpg']);
        expect(db.tables.attachments[0].original_filename).toBe('eliminado');
        expect(db.tables.attachments[1]).toEqual(file('f2', 'kept'));
        expect(db.tables.audio_transcriptions.map((t) => t.id)).toEqual(['t2']);
        expect(db.tables.conversations.map((c) => c.last_message_text)).toEqual([null, 'texto kept']);
        expect(await eraseDeletedMessages(NOW)).toBe(0);
    });

    it('is tried again if its file could not be removed', async () => {
        db.tables.messages = [message('gone', { deleted_at: ago(1) })];
        db.tables.attachments = [file('f1', 'gone')];
        db.fail = 'storage';
        await expect(eraseDeletedMessages(NOW)).rejects.toBeTruthy();
        expect(db.tables.messages[0].content).toBe('texto gone');
        db.fail = '';
        expect(await eraseDeletedMessages(NOW)).toBe(1);
    });

    it('waits while it is part of a report, and goes when the report is a year old', async () => {
        db.tables.messages = [message('reported', { deleted_at: ago(1) })];
        db.tables.content_reports = [{ id: 'r1', message_id: 'reported', created_at: ago(30) }];
        expect(await eraseDeletedMessages(NOW)).toBe(0);
        db.tables.content_reports[0].created_at = ago(370);
        await eraseOldReports(NOW);
        expect(db.tables.content_reports).toHaveLength(0);
        expect(await eraseDeletedMessages(NOW)).toBe(1);
    });

    it('goes through more than one batch', async () => {
        db.tables.messages = Array.from({ length: 250 }, (_, i) => message(`m${i}`, { deleted_at: ago(1) }));
        expect(await eraseDeletedMessages(NOW)).toBe(250);
    });
});

describe('a file never sent', () => {
    it('goes a day after it expired; one being sent or already sent does not', async () => {
        const unsent = { lifecycle_status: 'uploaded', expires_at: ago(2) };
        db.tables.attachments = [
            file('old', null, unsent), file('sending', null, { ...unsent, expires_at: ago(0.5) }), file('sent', 'm1', { expires_at: ago(9) }),
        ];
        expect(await eraseUnsentFiles(NOW)).toBe(1);
        expect(db.removed).toEqual(['old.jpg']);
        expect(db.tables.attachments.map((f) => f.id)).toEqual(['sending', 'sent']);
    });
});

describe('a deleted account', () => {
    it('leaves nothing it wrote only for itself, and keeps what it shared', async () => {
        db.tables.conversations = [{ id: 'self', conversation_type: 'direct' }, { id: 'beto', conversation_type: 'direct' }, { id: 'team', conversation_type: 'group' }];
        db.tables.conversation_participants = [
            { conversation_id: 'self', user_id: 'ana' }, { conversation_id: 'beto', user_id: 'ana' }, { conversation_id: 'beto', user_id: 'beto' },
            { conversation_id: 'team', user_id: 'ana' },
        ];
        db.tables.messages = [message('note', { conversation_id: 'self' }), message('toBeto', { conversation_id: 'beto' }), message('toTeam', { conversation_id: 'team' })];
        db.tables.attachments = [file('photo', 'note', { context_conversation_id: 'self' }), file('sentPhoto', 'toBeto', { context_conversation_id: 'beto' })];
        const task = (id: string, extra: Row = {}): Row => ({
            id, owner_user_id: 'ana', assigned_to_user_id: null, conversation_id: null, group_conversation_id: null, proposal_id: null, title: 'Ir al médico', description: 'x', ...extra,
        });
        db.tables.commitments = [
            task('own', { proposal_id: 'p1' }), task('inNotes', { conversation_id: 'self', assigned_to_user_id: 'ana' }),
            task('forBeto', { assigned_to_user_id: 'beto' }), task('withBeto', { conversation_id: 'beto' }), task('inTeam', { group_conversation_id: 'team' }),
            task('ofBeto', { owner_user_id: 'beto' }),
        ];
        db.tables.commitment_proposals = [{ id: 'p1', proposed_by_user_id: 'ana', title: 'Ir al médico' }];

        await erasePrivateNotes('ana');
        await eraseDeletedMessages(NOW);

        expect(db.tables.messages.map((m) => m.content)).toEqual(['', 'texto toBeto', 'texto toTeam']);
        expect(db.removed).toEqual(['photo.jpg']);
        expect(db.tables.commitments.filter((c) => c.title === ERASED_TITLE).map((c) => c.id)).toEqual(['own', 'inNotes']);
        expect(db.tables.commitment_proposals[0].title).toBe(ERASED_TITLE);
    });
});

describe('late commitments, for the notices', () => {
    it('are read once for everybody, and each person gets only theirs', async () => {
        const late = (id: string, owner: string, assigned: string | null, extra: Row = {}): Row => ({
            id, title: id, due_at: new Date(NOW - 3_600_000).toISOString(), status: 'accepted', archived_at: null, owner_user_id: owner, assigned_to_user_id: assigned, ...extra,
        });
        db.tables.commitments = [
            late('mine', 'ana', null), late('givenToAna', 'beto', 'ana'), late('givenToBeto', 'ana', 'beto'), late('older', 'ana', null, { due_at: ago(0.9) }),
            late('done', 'ana', null, { status: 'completed' }), late('archived', 'ana', null, { archived_at: ago(0) }),
        ];
        db.tables.profiles = [{ id: 'beto', full_name: 'Beto Soto' }, { id: 'ana', full_name: 'Ana' }];
        const deps = productionInitiativeDeps(new Date(NOW));
        const window = [new Date(NOW - 3 * 3_600_000).toISOString(), new Date(NOW).toISOString()] as const;
        expect((await deps.listOverdue('ana', ...window)).map((c) => c.id).sort()).toEqual(['givenToAna', 'mine']);
        expect((await deps.listOverdue('beto', ...window)).map((c) => c.id)).toEqual(['givenToBeto']);
        expect(await deps.listOwed('ana', ...window)).toMatchObject([{ id: 'givenToBeto' }]);
        expect((await deps.listOwed('beto', ...window)).map((c) => c.id)).toEqual(['givenToAna']);
        expect(await deps.listOverdue('nobody', ...window)).toEqual([]);
        expect(db.reads.commitments).toBe(1);
    });
});
