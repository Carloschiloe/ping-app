import crypto from 'node:crypto';

/** Short-lived tokens of the server (contact matches, invitations): prefix.payload.signature. */
function sign(prefix: string, encodedPayload: string): string {
    const key = process.env.ENCRYPTION_KEY;
    if (!key) throw new Error('ENCRYPTION_KEY is not configured');
    return crypto.createHmac('sha256', key).update(`${prefix}.${encodedPayload}`).digest('base64url');
}

export function createSignedToken(prefix: string, payload: object): string {
    const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    return `${prefix}.${encoded}.${sign(prefix, encoded)}`;
}

/** What the token says; null when it was altered or is not one of these. The caller checks each field. */
export function readSignedToken<T>(prefix: string, token: string): T | null {
    const [found, encoded, signature, ...rest] = token.trim().split('.');
    if (found !== prefix || !encoded || !signature || rest.length > 0) return null;
    const received = Buffer.from(signature);
    const expected = Buffer.from(sign(prefix, encoded));
    if (received.length !== expected.length || !crypto.timingSafeEqual(received, expected)) return null;
    try {
        return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    } catch {
        return null;
    }
}
