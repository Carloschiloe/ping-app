import { describe, expect, it } from 'vitest';
import { accepts, declines, readAnswer, readDictation, readMessage, readRequest } from '../src/utils/drivingScript';
import { readDecision, readSendRequest, readWho } from '../src/utils/drivingSend';

// Ways people really say things while driving, in Chile.
const contacts = [{ conversationId: 'a', name: 'Alejandra Pérez' }, { conversationId: 'e', name: 'Emi Soto' }, { conversationId: 'c', name: 'Constanza Ruiz' }];

describe('"¿Lo envío?"', () => {
    const decide = (said: string) => readDecision(readDictation(said));
    it.each(['Sí', 'Sí, está bien', 'Está bien', 'Sí, envíalo nomás', 'Envíalo por favor', 'Sí, mándalo ahora', 'Por supuesto', 'Sí, señor', 'Así nomás', 'Ya, mándaselo'])('"%s" sends', (said) => expect(decide(said)).toEqual({ kind: 'send' }));
    it.each(['No', 'Mejor no', 'No, mejor no', 'No, cancélalo', 'No lo envíes todavía', 'No envíes nada', 'Espera', 'No, déjalo', 'Más tarde', ''])('"%s" does not send', (said) => expect(decide(said)).toEqual({ kind: 'drop' }));
    it.each([
        ['No, dile que llego a las cinco', 'Llego a las cinco'],
        ['Sí, pero ponle que llego a las cinco', 'Llego a las cinco'],
        ['Sí, mándale que ya está bien', 'Ya está bien'],
    ])('"%s" changes it, and it is read back again', (said, text) => expect(decide(said)).toEqual({ kind: 'change', text }));
});

describe('"¿Qué le digo?"', () => {
    it.each(['Voy manejando', 'Ok', 'Gracias', 'Ya voy llegando', 'No puedo ahora', 'Después te llamo', 'Ya llegué', 'Sí'])('"%s" is the message', (said) => expect(readMessage(said)).toEqual({ kind: 'other', text: said }));
    it.each([['Nada', 'no'], ['No, gracias', 'no'], ['Más tarde', 'later'], ['', 'silence'], ['Apaga el modo conducir', 'stop_mode']])('"%s" is not', (said, kind) => expect(readMessage(said).kind).toBe(kind));
});

describe('asking for a message', () => {
    it.each(['Mándale a Alejandra un mensaje', 'Envíale un mensaje a Alejandra por favor', 'Le quiero mandar un mensaje a Alejandra', 'Me ayudas a mandar un mensaje a Alejandra', 'Envíale un mensaje por Vorian a Alejandra', 'Mándale un mensaje a la Ale'])('"%s": to her, and the words are still to come', (said) => expect(readSendRequest(said, contacts)).toEqual({ kind: 'to', contact: contacts[0], text: '' }));
    it.each(['Envíale a Alejandra un mensaje que diga que voy atrasado', 'Dile Alejandra que voy atrasado', 'Hay que avisarle a Alejandra que voy atrasado'])('"%s": with its words', (said) => expect(readSendRequest(said, contacts)).toEqual({ kind: 'to', contact: contacts[0], text: 'Voy atrasado' }));
    it('a short name never wins over the full one, nor an everyday word', () => {
        expect(readWho('es con Alejandra', contacts)).toEqual([contacts[0]]);
        expect(readSendRequest('Dile que voy', contacts)).toEqual({ kind: 'none' });
    });
});

describe('short answers', () => {
    it.each(['Sí', 'Sí, llámala', 'Llámala', 'Sí, llama a Alejandra', 'Dale, está bien'])('"¿Llamo?" "%s" calls', (said) => expect(accepts(readAnswer(said))).toBe(true));
    it.each(['No', 'Sí, pero mejor no', 'Después', 'No la llames', ''])('"¿Llamo?" "%s" does not', (said) => expect(accepts(readAnswer(said))).toBe(false));
    it.each(['No, sigue nomás', 'No te preocupes', 'No me interesa', 'No'])('"¿Te lo leo?" "%s" is a no', (said) => expect(declines(readAnswer(said))).toBe(true));
    it.each(['Sí', 'Léelo', 'Sí, está bien'])('"¿Te lo leo?" "%s" is not a no', (said) => expect(declines(readAnswer(said))).toBe(false));
    it.each(['Apaga el modo conducción', 'Quita el modo conducir', 'Detén el modo manejar', 'Apágate', 'Ya llegamos'])('"%s" ends driving mode', (said) => expect(readRequest(said).kind).toBe('stop_mode'));
});
