import { describe, expect, it } from 'vitest';
import {
    getDisplayNameValidationError,
    normalizeDisplayName,
    ownPhone,
} from '../src/utils/profile';

describe('onboarding de perfil', () => {
    it('normaliza un nombre comprensible sin inventar información', () => {
        expect(normalizeDisplayName('  María   José  ')).toBe('María José');
        expect(getDisplayNameValidationError('María José')).toBeNull();
    });

    it('rechaza nombres vacíos, mínimos insuficientes y caracteres de control', () => {
        expect(getDisplayNameValidationError(' ')).not.toBeNull();
        expect(getDisplayNameValidationError('A')).not.toBeNull();
        expect(getDisplayNameValidationError('Nombre\u0000oculto')).not.toBeNull();
    });

    it('exige el celular completo y dice qué le falta, sin completarlo', () => {
        for (const good of ['9 1234 5678', '912345678', '+56 9 1234 5678', '56912345678', '+56912345678']) expect(ownPhone(good).phone, good).toBe('+56912345678');
        expect(ownPhone('+34 600 123 123').phone).toBe('+34600123123');
        expect(ownPhone('').hint).toContain('9 1234 5678');
        expect(ownPhone('9 2214 597')).toEqual({ phone: null, hint: 'Falta 1 número.' });
        expect(ownPhone('+56 9 2214 597')).toEqual({ phone: null, hint: 'Falta 1 número.' });
        expect(ownPhone('9 1234 56789')).toEqual({ phone: null, hint: 'Sobra 1 número.' });
        expect(ownPhone('12345678').hint).toContain('empieza con 9');
        expect(ownPhone('569').hint).toContain('empieza con 9');
        for (const partial of ['+', '+5', '+56', '+34 600', '9']) expect(ownPhone(partial).phone, partial).toBeNull();
        expect(ownPhone('9 1234 5678').hint).toBe('Tu número: +56 9 1234 5678');
    });
});
