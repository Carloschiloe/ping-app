import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }));

describe('waiting list email check', () => {
    it('accepts real looking emails and lowercases them', async () => {
        const { cleanEmail } = await import('../src/waitlist/waitlist.routes');
        expect(cleanEmail('  Ana@Correo.CL ')).toBe('ana@correo.cl');
        expect(cleanEmail('sin-arroba')).toBeNull();
        expect(cleanEmail('a@b')).toBeNull();
        expect(cleanEmail('x'.repeat(250) + '@a.cl')).toBeNull();
        expect(cleanEmail(42)).toBeNull();
    });
});
