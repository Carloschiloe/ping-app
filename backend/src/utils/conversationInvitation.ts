import crypto from 'node:crypto';
import { AppError } from './AppError';
import { createSignedToken, readSignedToken } from './signedToken';

const INVITATION_TTL_MS = 15 * 60 * 1000;
const TOKEN_PREFIX = 'PING1';

type InvitationPayload = {
    version: 1;
    inviterUserId: string;
    inviteeUserId: string;
    expiresAt: number;
    nonce: string;
};

export function createConversationInvitation(
    inviterUserId: string,
    inviteeUserId: string,
    now = Date.now()
) {
    const payload: InvitationPayload = {
        version: 1,
        inviterUserId,
        inviteeUserId,
        expiresAt: now + INVITATION_TTL_MS,
        nonce: crypto.randomBytes(12).toString('base64url'),
    };
    return {
        token: createSignedToken(TOKEN_PREFIX, payload),
        expiresIn: INVITATION_TTL_MS / 1000,
    };
}

export function verifyConversationInvitation(token: string, now = Date.now()) {
    const payload = readSignedToken<InvitationPayload>(TOKEN_PREFIX, token);
    if (
        !payload
        || payload.version !== 1
        || typeof payload.inviterUserId !== 'string'
        || typeof payload.inviteeUserId !== 'string'
        || typeof payload.expiresAt !== 'number'
        || typeof payload.nonce !== 'string'
    ) {
        throw new AppError('La invitación no es válida', 400);
    }
    if (payload.expiresAt <= now) {
        throw new AppError('La invitación expiró. Pide una nueva.', 410);
    }
    if (payload.expiresAt > now + INVITATION_TTL_MS + 5_000) {
        throw new AppError('La invitación no es válida', 400);
    }
    return payload;
}
