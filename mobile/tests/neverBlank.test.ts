import { readFileSync } from 'fs';
import { describe, expect, it } from 'vitest';
import { withKnownPeople } from '../src/utils/deviceContacts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('Vorian nunca queda en blanco', () => {
    it('«Nuevo chat» lee la lista tal como la manda el servidor: dentro de un objeto', () => {
        const fresh: { conversations?: any[] } = { conversations: [] };
        const used: { conversations?: any[] } = { conversations: [{ id: 'c1', otherUser: { id: 'u1', full_name: 'Ana' } }] };
        expect(withKnownPeople([], fresh.conversations)).toEqual([]);
        expect(withKnownPeople([], used.conversations).map(({ name }) => name)).toEqual(['Ana']);
        expect(read('src/screens/NewChatScreen.tsx')).toContain('withKnownPeople(deviceContacts, chats?.conversations)');
        // With its shape declared, reading it wrong no longer compiles.
        expect(read('src/api/query-modules/conversations.ts')).toContain("queryFn: (): Promise<{ conversations?: any[] }> => apiClient.get('/conversations')");
    });

    it('si una pantalla falla, se avisa y hay cómo volver', () => {
        expect(read('App.tsx')).toMatch(/<ErrorScreen>\s*<AppContent \/>\s*<\/ErrorScreen>/);
        const screen = read('src/components/ErrorScreen.tsx');
        expect(screen).toContain('reportAppError(error');
        expect(screen).toContain('Volver a mis chats');
    });

    it('si no cargan las letras, abre igual', () => {
        expect(read('src/design/typography.ts')).toContain('return loaded || !!error;');
    });
});
