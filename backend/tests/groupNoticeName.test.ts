import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSupabaseAdminMock, setSupabaseAdminMock, supabaseAdminMockModule } from './helpers/supabaseMock';

// In a group, the phone notice says which group it comes from.

const send = vi.hoisted(() => vi.fn(async (_message: any) => ({ data: [] })));
vi.mock('../src/lib/supabaseAdmin', () => supabaseAdminMockModule());
vi.mock('../src/services/notification.service', () => ({ NotificationService: { sendPushNotifications: send } }));
vi.mock('../src/services/focusMode.service', () => ({ withoutPeopleInFocus: async (ids: string[]) => new Set(ids) }));

import { notifyNewMessage } from '../src/services/messageNotice.service';
import { notifyPeople } from '../src/services/agreementNotice.service';

const world = (conversations: any) => setSupabaseAdminMock(createSupabaseAdminMock({
    conversation_participants: [{ data: [{ user_id: 'beto', profiles: { expo_push_token: 't' } }], error: null }],
    profiles: [{ data: { full_name: 'Alejandra' }, error: null }],
    conversations: [conversations],
}));
const group = { data: { conversation_type: 'group', name: 'Equipo' }, error: null };

beforeEach(() => { send.mockClear(); });

describe('a new message', () => {
    it('in a group: the group, and who wrote', async () => {
        world(group);
        await notifyNewMessage('ale', 'g', 'Llego a las 5');
        expect(send.mock.calls[0][0]).toMatchObject({ title: 'Equipo', body: 'Alejandra: Llego a las 5', data: { conversationId: 'g' } });
    });

    it('a voice message in a group too', async () => {
        world(group);
        await notifyNewMessage('ale', 'g', '[audio]https://x');
        expect(send.mock.calls[0][0].body).toBe('Alejandra: 🎤 Mensaje de voz');
    });

    it('between two people it stays as it was', async () => {
        world({ data: { conversation_type: 'direct', name: null }, error: null });
        await notifyNewMessage('ale', 'c', 'Hola');
        expect(send.mock.calls[0][0]).toMatchObject({ title: 'Alejandra', body: 'Hola' });
    });

    it('if the group cannot be read, the notice still goes out', async () => {
        world({ data: null, error: { code: 'XX' } });
        await notifyNewMessage('ale', 'g', 'Hola');
        expect(send.mock.calls[0][0]).toMatchObject({ title: 'Alejandra', body: 'Hola' });
    });
});

describe('an agreement', () => {
    const tell = (chatId?: string) => notifyPeople('ale', ['beto'], (name) => ({ title: `${name} aceptó`, body: '"Informe".' }),
        { type: 'commitment_accepted', commitmentId: 'c1' }, chatId);
    const people = [{ id: 'ale', full_name: 'Alejandra' }, { id: 'beto', full_name: 'Beto', expo_push_token: 't' }];

    it('names the group it was agreed in', async () => {
        setSupabaseAdminMock(createSupabaseAdminMock({ profiles: [{ data: people, error: null }], conversations: [group] }));
        await tell('g');
        expect(send.mock.calls[0][0][0]).toMatchObject({ title: 'Alejandra aceptó', body: '"Informe".\nGrupo: Equipo' });
    });

    it('without a group, nothing is added', async () => {
        setSupabaseAdminMock(createSupabaseAdminMock({ profiles: [{ data: people, error: null }] }));
        await tell();
        expect(send.mock.calls[0][0][0].body).toBe('"Informe".');
    });
});
