import { beforeEach, describe, expect, it, vi } from 'vitest';

// Leaving a group and taking somebody out: who may, who stays in charge, and what the chat tells.

const db = vi.hoisted(() => ({
    type: 'group', members: [] as any[], closedBy: null as string | null, lines: [] as any[], failDelete: false,
}));

vi.mock('../src/services/conversationApplication.service', () => ({
    createConversationWithParticipants: vi.fn(),
    tombstoneConversation: async (_id: string, actor: string) => {
        // The database only lets an admin close it.
        if (db.members.find((m) => m.user_id === actor)?.role !== 'admin') throw new Error('not admin');
        db.closedBy = actor;
    },
}));
vi.mock('../src/services/message.service', () => ({
    insertSystemMessage: async (...args: any[]) => { db.lines.push(args); return null; },
}));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: (table: string) => {
            const where: Record<string, any> = {};
            let change: any = null;
            let remove = false;
            const rows = () => db.members.filter((m) => !where.user_id || m.user_id === where.user_id);
            const result = () => {
                if (table === 'conversations') return { data: { conversation_type: db.type, name: 'Equipo' }, error: null };
                if (remove) {
                    if (db.failDelete) return { data: null, error: new Error('down') };
                    const gone = rows();
                    db.members = db.members.filter((m) => !gone.includes(m));
                    return { data: null, error: null };
                }
                if (change) rows().forEach((m) => Object.assign(m, change));
                return { data: rows().map((m) => ({ ...m })), error: null };
            };
            const one = async () => { const { data, error } = result(); return { data: Array.isArray(data) ? data[0] ?? null : data, error }; };
            const chain: any = {
                select: () => chain, is: () => chain, order: () => chain,
                eq: (column: string, value: any) => { where[column] = value; return chain; },
                update: (value: any) => { change = value; return chain; },
                delete: () => { remove = true; return chain; },
                single: one, maybeSingle: one,
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            return chain;
        },
    },
}));

import { removeFromGroup } from '../src/services/groupMembership.service';

const NAMES: Record<string, string> = { carlos: 'Carlos', ale: 'Alejandra', beto: 'Beto' };
const member = (user_id: string, role = 'member') => ({ user_id, role, profiles: { full_name: NAMES[user_id] } });
const roles = () => Object.fromEntries(db.members.map((m) => [m.user_id, m.role]));

beforeEach(() => {
    // In the order they joined.
    Object.assign(db, {
        type: 'group', members: [member('carlos', 'admin'), member('ale'), member('beto')],
        closedBy: null, lines: [], failDelete: false,
    });
});

describe('leaving a group', () => {
    it('anybody may leave, and the chat says so', async () => {
        expect(await removeFromGroup('beto', 'g', 'beto')).toEqual({ closed: false });
        expect(roles()).toEqual({ carlos: 'admin', ale: 'member' });
        expect(db.lines).toEqual([['g', 'Beto salió del grupo', 'beto', { groupNotice: true }, 'group_members_changed']]);
    });

    it('when the only admin leaves, whoever has been there the longest takes over', async () => {
        await removeFromGroup('carlos', 'g', 'carlos');
        expect(roles()).toEqual({ ale: 'admin', beto: 'member' });
        expect(db.lines[0][1]).toBe('Carlos salió del grupo. Ahora administra Alejandra');
    });

    it('with another admin left, nobody is promoted', async () => {
        db.members[2].role = 'admin';
        await removeFromGroup('carlos', 'g', 'carlos');
        expect(roles()).toEqual({ ale: 'member', beto: 'admin' });
        expect(db.lines[0][1]).toBe('Carlos salió del grupo');
    });

    it('the last one to leave closes the group, admin or not', async () => {
        db.members = [member('beto')];
        expect(await removeFromGroup('beto', 'g', 'beto')).toEqual({ closed: true });
        expect(db.closedBy).toBe('beto');
        expect(db.lines).toEqual([]);
    });

    it('if it could not be saved, the chat does not say they left', async () => {
        db.failDelete = true;
        await expect(removeFromGroup('beto', 'g', 'beto')).rejects.toMatchObject({ statusCode: 500 });
        expect(db.lines).toEqual([]);
    });
});

describe('taking somebody out', () => {
    it('an admin may, and the chat says who did it', async () => {
        await removeFromGroup('carlos', 'g', 'ale');
        expect(roles()).toEqual({ carlos: 'admin', beto: 'member' });
        expect(db.lines[0][1]).toBe('Carlos sacó a Alejandra');
    });

    it('who is not an admin may not', async () => {
        await expect(removeFromGroup('ale', 'g', 'beto')).rejects.toMatchObject({ statusCode: 403 });
        expect(db.members).toHaveLength(3);
    });

    it('who is not in the group may not, nor learns who is', async () => {
        await expect(removeFromGroup('otro', 'g', 'beto')).rejects.toMatchObject({ statusCode: 403 });
        expect(db.members).toHaveLength(3);
    });

    it('somebody who is no longer there cannot be taken out again', async () => {
        await expect(removeFromGroup('carlos', 'g', 'otro')).rejects.toMatchObject({ statusCode: 404 });
        expect(db.lines).toEqual([]);
    });

    it('a chat between two people cannot be left this way', async () => {
        db.type = 'direct';
        await expect(removeFromGroup('ale', 'g', 'ale')).rejects.toMatchObject({ statusCode: 400 });
        expect(db.members).toHaveLength(3);
    });
});
