import { describe, expect, it } from 'vitest';
import { groupInitialsOf, initialsOf } from '../src/utils/initials';
import { messagePreview } from '../src/utils/messagePreview';

describe('the letters of an avatar', () => {
    it('are the first and last name, whatever the spaces', () => {
        expect(initialsOf('Beto Rojas')).toBe('BR');
        expect(initialsOf('  Alejandra  Fernández de Ulloa ')).toBe('AU');
        expect(initialsOf('Beto')).toBe('BE');
    });
    it('fall back to the email, and never break without either', () => {
        expect(initialsOf('', 'carla@ejemplo.cl')).toBe('CA');
        expect(initialsOf(null, null)).toBe('?');
    });
    it('of a group are its first two words', () => {
        expect(groupInitialsOf('Proyecto Puerto Montt')).toBe('PP');
        expect(groupInitialsOf('Familia')).toBe('FA');
    });
});

describe('the last message shown in the chat list', () => {
    it('never shows an address in place of what was sent', () => {
        expect(messagePreview({ content: '[audio]https://x/y.m4a' })).toBe('Audio');
        expect(messagePreview({ content: '[imagen]https://x/y.jpg' })).toBe('Imagen');
        expect(messagePreview({ content: '[video]https://x/y.mp4' })).toBe('Video');
        expect(messagePreview({ content: '[document=Informe.pdf]https://x/y' })).toBe('Informe.pdf');
        expect(messagePreview({ text: '[location] Oficina' })).toBe('Ubicación: Oficina');
    });
    it('leaves an ordinary message as it was written', () => {
        expect(messagePreview({ content: 'Llego en 10' })).toBe('Llego en 10');
        expect(messagePreview(null)).toBe('');
    });
});
