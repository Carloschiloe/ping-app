import { beforeEach, describe, expect, it, vi } from 'vitest';

const { rows } = vi.hoisted(() => ({
    rows: [{ id: 'u2', full_name: 'Ana', avatar_url: null, phone: '+56911111111', email: 'Ana@Example.com' }],
}));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        from: () => {
            let found: any[] = [];
            const query: any = {
                select: () => query,
                in: (column: 'phone' | 'email', values: string[]) => {
                    found = rows.filter((row) => values.includes(column === 'email' ? row.email.toLowerCase() : row.phone));
                    return query;
                },
                neq: () => query,
                limit: async () => ({ data: found, error: null }),
            };
            return query;
        },
    },
}));

import { syncContacts } from '../src/controllers/user.controller';

const ask = async (phones: string[], emails: string[]) => {
    const json = vi.fn();
    await syncContacts({ user: { id: 'me' }, body: { phones, emails } } as any, { json, status: () => ({ json }) } as any);
    return json.mock.calls[0][0].users;
};

describe('who of my contacts is in Vorian', () => {
    beforeEach(() => { process.env.ENCRYPTION_KEY = '01234567890123456789012345678901'; });

    it('says which of my contacts it was, and never the data I did not have', async () => {
        const [byPhone] = await ask(['+56911111111', '+56900000000'], []);
        expect(byPhone).toMatchObject({ id: 'u2', phone: '+56911111111' });
        expect(byPhone).not.toHaveProperty('email');

        const [byEmail] = await ask([], ['ana@example.com']);
        expect(byEmail).toMatchObject({ id: 'u2', email: 'ana@example.com' });
        expect(byEmail).not.toHaveProperty('phone');

        expect(await ask(['+56900000000'], [])).toEqual([]);
    });
});
