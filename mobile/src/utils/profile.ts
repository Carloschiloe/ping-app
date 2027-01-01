export function normalizeDisplayName(value: string): string {
    return value.trim().replace(/\s+/g, ' ');
}

export function getDisplayNameValidationError(value: string): string | null {
    const normalized = normalizeDisplayName(value);
    if (normalized.length < 2) return 'Ingresa un nombre de al menos 2 caracteres.';
    if (normalized.length > 100) return 'El nombre no puede superar los 100 caracteres.';
    if (/[\u0000-\u001f\u007f]/.test(normalized)) return 'El nombre contiene caracteres no permitidos.';
    return null;
}

const grouped = (mobile: string) => `${mobile.slice(0, 1)} ${mobile.slice(1, 5)} ${mobile.slice(5)}`.trim();

/**
 * The person's own number while they write it. Chile unless it starts with
 * another country's code. `phone` only when it is complete; `hint` says what it
 * is missing, and never fills anything in for them.
 */
export function ownPhone(value: string): { phone: string | null; hint: string } {
    const text = value.trim();
    let digits = text.replace(/\D/g, '');
    if (!digits) return { phone: null, hint: 'Son 9 números y empieza con 9. Ejemplo: 9 1234 5678' };
    if (text.startsWith('+') && !digits.startsWith('56') && !'56'.startsWith(digits)) {
        const complete = /^[1-9]\d{7,14}$/.test(digits);
        return { phone: complete ? `+${digits}` : null, hint: complete ? `Tu número: +${digits}` : 'Faltan números. Escríbelo con el código de tu país.' };
    }
    if (text.startsWith('+') || (digits.startsWith('56') && digits.length > 9)) digits = digits.replace(/^56/, '');
    if (!digits) return { phone: null, hint: 'Ahora escribe tus 9 números. Ejemplo: 9 1234 5678' };
    if (!digits.startsWith('9')) return { phone: null, hint: 'El celular empieza con 9. Ejemplo: 9 1234 5678' };
    const missing = 9 - digits.length;
    if (missing > 0) return { phone: null, hint: missing === 1 ? 'Falta 1 número.' : `Faltan ${missing} números.` };
    if (missing < 0) return { phone: null, hint: missing === -1 ? 'Sobra 1 número.' : `Sobran ${-missing} números.` };
    return { phone: `+56${digits}`, hint: `Tu número: +56 ${grouped(digits)}` };
}
