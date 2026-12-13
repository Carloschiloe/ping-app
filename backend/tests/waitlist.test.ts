import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { cleanOrigin, homePage, HOME_PAGE } from '../src/legal/home';
import { PRIVACY_PAGE } from '../src/legal/pages';

describe('vorian.app waiting list', () => {
    it('home asks for an email with a form that works without scripts', () => {
        expect(HOME_PAGE).toContain('Llegó Vorian.');
        expect(HOME_PAGE).toContain('action="/lista-espera"');
        expect(HOME_PAGE).toContain('type="email"');
        expect(HOME_PAGE).not.toMatch(/<script/i);
    });

    it('keeps the network the visit came from and only plain words', () => {
        expect(homePage({ origin: 'tiktok' })).toContain('name="origen" value="tiktok"');
        expect(cleanOrigin('TikTok')).toBe('tiktok');
        expect(cleanOrigin('"><script>')).toBeNull();
        expect(cleanOrigin(['x'])).toBeNull();
    });

    it('thanks the person instead of showing the form again', () => {
        const page = homePage({ state: 'anotado' });
        expect(page).toContain('¡Listo, estás en la lista!');
        expect(page).not.toContain('action="/lista-espera"');
        expect(homePage({ state: 'error' })).toContain('Revisa el correo');
    });

    it('privacy page explains the waiting list', () => {
        expect(PRIVACY_PAGE).toContain('Lista de espera');
        expect(PRIVACY_PAGE).toContain('únicamente para avisarte del lanzamiento');
    });

    it('the table is closed to the app and the browser', () => {
        const sql = readFileSync(join(__dirname, '../../supabase/migrations/20261212120000_waitlist.sql'), 'utf8');
        expect(sql).toContain('enable row level security');
        expect(sql).toContain('revoke all on public.waitlist from anon, authenticated');
    });
});
