import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { hasMatch, searchStatus, snippetAround, splitByMatch } from '../src/utils/searchText';
import { searchSections } from '../src/utils/globalSearch';

const src = (file: string) => readFileSync(join(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');
const hits = (text: string, query: string) => splitByMatch(text, query).filter((part) => part.hit).map((part) => part.text);

describe('marking what was searched', () => {
    it('marks the text as it was written, with or without accents', () => {
        expect(hits('El CAMIÓN y otro camion', 'camion')).toEqual(['CAMIÓN', 'camion']);
        expect(hits('lo veo manana', 'mañana')).toEqual(['manana']);
    });
    it('never changes or loses a letter', () => {
        for (const text of ['👏 Mañana 👨‍👩‍👧 café', 'İstanbul ß ﬁn', 'cafe\u0301 solo', '']) {
            expect(splitByMatch(text, 'a').map((part) => part.text).join('')).toBe(text);
        }
    });
    it('takes signs as they are', () => {
        expect(hits('son $180.000 (IVA)', '$180.000 (')).toEqual(['$180.000 (']);
        expect(hasMatch('son $180x000', '$180.000')).toBe(false);
        expect(splitByMatch('hola', '  ')).toEqual([{ text: 'hola', hit: false }]);
    });
    it('shows the piece of a long message where it is', () => {
        const long = 'Te cuento que ayer estuvimos en la bodega revisando todo y la factura no aparece';
        expect(snippetAround(long, 'factura')).toMatch(/^….{0,24}factura no aparece$/);
        expect(snippetAround('La factura', 'factura')).toBe('La factura');
    });
});

describe('what the bar says', () => {
    const base = { query: 'factura', loading: false, failed: false, total: 12, more: false, index: 2 };
    it('says where you are, or why there is nothing', () => {
        expect(searchStatus(base)).toBe('3 de 12');
        expect(searchStatus({ ...base, more: true })).toBe('3 de 12+');
        expect(searchStatus({ ...base, total: 0 })).toBe('Sin resultados');
        expect(searchStatus({ ...base, loading: true })).toBe('Buscando…');
        expect(searchStatus({ ...base, failed: true })).toBe('No se pudo buscar');
        expect(searchStatus({ ...base, query: 'f' })).toBe('Escribe una palabra');
    });
});

describe('the results of all chats', () => {
    const chats = [
        { id: 'c1', otherUser: { full_name: 'Beto Rojas' } },
        { id: 'g1', isGroup: true, groupMetadata: { name: 'Obra' } },
        { id: 'me', isSelf: true },
    ];
    const message = (id: string, chat: string, sender: string) =>
        ({ id, conversation_id: chat, sender_id: sender, text: 'el camión', created_at: '2026-12-01T12:00:00Z', sender: { full_name: 'Ana Soto' } });
    const found = {
        messages: [message('m1', 'c1', 'yo'), message('m2', 'g1', 'ana'), message('m3', 'me', 'yo')],
        profiles: [{ id: 'p', full_name: 'Camila' }], conversations: [], commitments: [{ id: 'k', title: 'Pagar' }],
    };
    it('say which chat each message is in', () => {
        const rows = searchSections(found, 'camion', chats, 'yo').find((section) => section.key === 'messages')!.rows;
        expect(rows.map((row) => [row.name, row.line])).toEqual([
            ['Beto Rojas', 'Tú: el camión'], ['Obra', 'Ana: el camión'], ['Para mí', 'el camión'],
        ]);
    });
    it('can be only one kind', () => {
        expect(searchSections(found, 'camion', chats, 'yo', 'commitments').map((section) => section.key)).toEqual(['commitments']);
        expect(searchSections(null, 'camion', chats)).toEqual([]);
    });
});

describe('searching inside a chat', () => {
    const chat = src('screens/ChatScreen.tsx');
    it('opens from the chat info and gives way to the search', () => {
        expect(src('screens/ChatInfoScreen.tsx')).toContain('searchAt: Date.now()');
        expect(chat).toContain('if (route.params.searchAt) startSearch();');
        expect(chat).toContain('<ChatSearchField');
        expect(chat).toContain('<ChatSearchSteps');
    });
    it('a message is drawn again when what is searched changes', () => {
        expect(chat).toContain('foundId, foundTerm,');
        expect(src('components/MessageItem.tsx')).toContain('prev.found === next.found &&\n        prev.foundNow === next.foundNow');
    });
    it('older pages of a window ask for what is older, not for the window again', () => {
        expect(src('api/query-modules/conversations.ts')).toContain("else if (scrollToMessageId) params.append('scrollToMessageId', scrollToMessageId);");
    });
});
