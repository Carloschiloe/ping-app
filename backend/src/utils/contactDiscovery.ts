import crypto from 'node:crypto';
import { AppError } from './AppError';
import { createSignedToken, readSignedToken } from './signedToken';

const CONTACT_PROOF_TTL_MS = 10 * 60 * 1000;
const TOKEN_PREFIX = 'PINGC1';

type ContactProofPayload = {
    version: 1;
    requesterUserId: string;
    matchedUserId: string;
    expiresAt: number;
    nonce: string;
};

export function createContactProof(
    requesterUserId: string,
    matchedUserId: string,
    now = Date.now()
) {
    const payload: ContactProofPayload = {
        version: 1,
        requesterUserId,
        matchedUserId,
        expiresAt: now + CONTACT_PROOF_TTL_MS,
        nonce: crypto.randomBytes(12).toString('base64url'),
    };
    return {
        proof: createSignedToken(TOKEN_PREFIX, payload),
        expiresIn: CONTACT_PROOF_TTL_MS / 1000,
    };
}

export function verifyContactProof(proof: string, now = Date.now()) {
    const payload = readSignedToken<ContactProofPayload>(TOKEN_PREFIX, proof);
    if (
        !payload
        || payload.version !== 1
        || typeof payload.requesterUserId !== 'string'
        || typeof payload.matchedUserId !== 'string'
        || typeof payload.expiresAt !== 'number'
        || typeof payload.nonce !== 'string'
    ) {
        throw new AppError('La coincidencia del contacto no es válida', 400);
    }
    if (payload.expiresAt <= now) {
        throw new AppError('La coincidencia del contacto expiró. Actualiza tus contactos.', 410);
    }
    if (payload.expiresAt > now + CONTACT_PROOF_TTL_MS + 5_000) {
        throw new AppError('La coincidencia del contacto no es válida', 400);
    }
    return payload;
}

export function verifyContactProofForRequester(
    proof: string,
    requesterUserId: string,
    now = Date.now()
) {
    const payload = verifyContactProof(proof, now);
    if (payload.requesterUserId !== requesterUserId) {
        throw new AppError('Esta coincidencia pertenece a otra cuenta', 403);
    }
    return payload;
}
