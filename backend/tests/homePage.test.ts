import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { HOME_PAGE } from '../src/legal/home';

describe('vorian.app home page', () => {
    it('says what Vorian is, who runs it and links the legal pages', () => {
        expect(HOME_PAGE).toContain('Tu vida conectada.');
        expect(HOME_PAGE).toContain('Tu mente más libre.');
        expect(HOME_PAGE).toContain('Vorian es un producto de Marvex');
        expect(HOME_PAGE).toContain('mailto:contacto@marvex.cl');
        for (const path of ['/privacidad', '/terminos', '/cuenta/eliminar']) expect(HOME_PAGE).toContain(`href="${path}"`);
    });

    it('includes a playable introduction with local video and poster assets', () => {
        expect(HOME_PAGE).toContain('<video controls playsinline preload="none"');
        expect(HOME_PAGE).toContain('poster="/landing/vorian-intro-poster.webp"');
        expect(HOME_PAGE).toContain('src="/landing/vorian-intro.mp4" type="video/mp4"');
        for (const file of ['vorian-intro.mp4', 'vorian-intro-poster.webp']) {
            expect(existsSync(join(__dirname, '../public/landing', file))).toBe(true);
        }
    });

    it('is served at the root address', () => {
        const app = readFileSync(join(__dirname, '../src/app.ts'), 'utf8');
        expect(app).toContain("app.get('/', (req, res) => {");
    });
});
