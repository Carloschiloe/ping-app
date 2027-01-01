import { describe, expect, it } from 'vitest';
import { contactQuestions, mapDeviceContacts, markRegistered, normalizePhone, withKnownPeople } from '../src/utils/deviceContacts';

describe('deviceContacts — normalización privada para matching', () => {
    it('normaliza teléfonos chilenos locales e internacionales y rechaza valores ambiguos', () => {
        expect(normalizePhone('9 8765 4321')).toBe('+56987654321');
        expect(normalizePhone('+56 9 8765 4321')).toBe('+56987654321');
        expect(normalizePhone('123')).toBeNull();
    });

    it('completa los celulares chilenos guardados sin el 9 de adelante, y no toca los de otros países', () => {
        expect(normalizePhone('+56 9221 4500')).toBe('+56992214500');
        expect(normalizePhone('9221 4500')).toBe('+56992214500');
        expect(normalizePhone('+56 65 262 1234')).toBe('+56652621234');
        expect(normalizePhone('+92214500')).toBe('+92214500');
        expect(normalizePhone('+34 612 345 678')).toBe('+34612345678');
    });

    it('reconoce a la persona por cualquiera de sus números', () => {
        const [ana, leo] = mapDeviceContacts([
            { id: '1', fullName: 'Ana', phones: [{ number: '911111111' }, { number: '922222222' }] },
            { id: '2', fullName: 'Leo', phones: [{ number: '933333333' }] },
        ]);
        expect(contactQuestions([ana, leo], 2)).toEqual([
            { phones: ['+56911111111', '+56922222222'], emails: [] },
            { phones: ['+56933333333'], emails: [] },
        ]);
        const marked = markRegistered([ana, leo], [{ id: 'u1', full_name: 'Ana P', phone: '+56922222222', contactProof: 'p' }]);
        expect(marked.map((contact) => contact.registered?.id)).toEqual(['u1', undefined]);
    });

    it('con quien ya conversas sale en Vorian, primero y una sola vez, aunque su cuenta no tenga número', () => {
        const agenda = [{ id: '1', name: 'Zoe' }, { id: '2', name: 'Ana', registered: { id: 'u1', contactProof: 'p' } }];
        const chats = [
            { id: 'c1', otherUser: { id: 'u1', full_name: 'Ana P' } },
            { id: 'c2', otherUser: { id: 'u2', full_name: 'Alejandra' } },
            { id: 'c3', isGroup: true, otherUser: { id: 'u3' } },
            { id: 'c4', isSelf: true, otherUser: { id: 'me' } },
        ];
        const list = withKnownPeople(agenda, chats);
        expect(list.map(({ name, conversationId }) => [name, conversationId])).toEqual([['Alejandra', 'c2'], ['Ana', 'c1'], ['Zoe', undefined]]);
        expect(withKnownPeople(agenda, undefined).map(({ name }) => name)).toEqual(['Ana', 'Zoe']);
    });

    it('proyecta solo nombre, primer teléfono válido y primer email válido', () => {
        expect(mapDeviceContacts([
            {
                id: '1',
                fullName: '  Ana Pérez ',
                phones: [{ number: '123' }, { number: '987654321' }],
                emails: [{ email: 'invalid' }, { email: ' ANA@EXAMPLE.COM ' }],
            },
            { id: '2', fullName: 'Sin datos', phones: [], emails: [] },
        ])).toEqual([
            {
                id: '1',
                name: 'Ana Pérez',
                phone: '+56987654321',
                email: 'ana@example.com',
            },
        ]);
    });
});
