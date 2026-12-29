export type CallBridgeStatus =
    | 'joining'
    | 'waiting'
    | 'accepted'
    | 'connected'
    | 'error';

export type CallBridgeMessage = {
    type: 'call-status';
    status: CallBridgeStatus;
};

// The web view compares this against the page's origin alone ("https://host",
// no path), so "https://host/*" never matched: any change of page inside it,
// like the live voice switching to its backup voice, was sent to Chrome
// (2026-11-15). The list names the origin; isCallPageUrl then requires that
// exact origin, so a look-alike host cannot load inside the app.
export function buildCallPageOriginWhitelist(apiUrl: string): string[] {
    return [new URL(apiUrl).origin];
}

export function isCallPageUrl(apiUrl: string, url: string): boolean {
    if (url === 'about:blank') return true;
    try { return new URL(url).origin === new URL(apiUrl).origin; } catch { return false; }
}

/** The other messages of the call page: camera, pictures, speaker and sound problems. */
export type CallPageEvent =
    | { type: 'call-camera'; on: boolean; ok: boolean }
    | { type: 'call-videos'; count: number }
    | { type: 'call-route'; route: 'speaker' | 'earpiece'; ok: boolean }
    | { type: 'call-sound'; problem: string };

export function parseCallPageEvent(raw: string): CallPageEvent | null {
    try {
        const value = JSON.parse(raw);
        if (value?.type === 'call-camera') return { type: 'call-camera', on: value.on === true, ok: value.ok === true };
        if (value?.type === 'call-videos' && Number.isInteger(value.count)) return { type: 'call-videos', count: value.count };
        if (value?.type === 'call-route' && ['speaker', 'earpiece'].includes(value.route)) return { type: 'call-route', route: value.route, ok: value.ok === true };
        if (value?.type === 'call-sound' && /^[a-z_]{3,40}$/.test(value.problem)) return { type: 'call-sound', problem: value.problem };
    } catch {
        return null;
    }
    return null;
}

export function getAllowedCallPermissionResources(isVideo: boolean): string[] {
    return isVideo ? ['AUDIO_CAPTURE', 'VIDEO_CAPTURE'] : ['AUDIO_CAPTURE'];
}

export function buildCallPageUrl(
    apiUrl: string,
    params: {
        appId: string;
        token: string;
        channel: string;
        video: boolean;
        /** Only in groups: this person's number in the call. */
        uid?: number;
        timestamp?: number;
    }
) {
    const baseUrl = apiUrl.replace(/\/+$/, '');
    const query = new URLSearchParams({
        appId: params.appId,
        token: params.token,
        channel: params.channel,
        video: String(params.video),
        t: String(params.timestamp ?? Date.now()),
    });

    if (params.uid) query.set('uid', String(params.uid));

    return `${baseUrl}/call?${query.toString()}`;
}

export function parseCallBridgeMessage(raw: string): CallBridgeMessage | null {
    try {
        const value = JSON.parse(raw);
        if (
            value?.type === 'call-status'
            && ['joining', 'waiting', 'accepted', 'connected', 'error'].includes(value.status)
        ) {
            return value as CallBridgeMessage;
        }
    } catch {
        return null;
    }
    return null;
}

/** How many other people are in the call right now; null if the message is about something else. */
export function parseCallPeople(raw: string): number | null {
    try {
        const value = JSON.parse(raw);
        if (value?.type === 'call-people' && Number.isInteger(value.count) && value.count >= 0) return value.count;
    } catch {
        return null;
    }
    return null;
}

// What a «hangup» from someone does to me, and what mine says to the others.
// Between two people it always ends the call. In a group it only matters while
// nobody has joined: then it stops the phones that are still ringing.
export function hangupEndsMyCall(isGroup: boolean, othersInCall: number): boolean {
    return !isGroup || othersInCall === 0;
}

// Meeting summaries: what the call page says about this phone's recording.
export type MeetingRecordingState = 'recording' | 'unavailable' | 'uploading' | 'uploaded' | 'upload-failed' | 'cancelled';

export type MeetingBridgeMessage = {
    type: 'meeting-recording';
    state: MeetingRecordingState;
    startedAt?: string;
    seconds?: number;
    /** Where each piece this phone kept sits in the call; null when it kept everything. */
    pieces?: MeetingPiece[] | null;
};

export type MeetingPiece = { at: number; from: number; len: number };

const MAX_PIECES = 20_000;

function readPieces(value: unknown): MeetingPiece[] | null {
    if (!Array.isArray(value) || value.length > MAX_PIECES) return null;
    const ok = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
    const pieces = value.filter((p: any) => p && ok(p.at) && ok(p.from) && ok(p.len)).map((p: any) => ({ at: p.at, from: p.from, len: p.len }));
    return pieces.length === value.length ? pieces : null;
}

export function parseMeetingBridgeMessage(raw: string): MeetingBridgeMessage | null {
    try {
        const value = JSON.parse(raw);
        if (
            value?.type === 'meeting-recording'
            && ['recording', 'unavailable', 'uploading', 'uploaded', 'upload-failed', 'cancelled'].includes(value.state)
        ) {
            return {
                type: 'meeting-recording',
                state: value.state,
                startedAt: typeof value.startedAt === 'string' ? value.startedAt : undefined,
                seconds: typeof value.seconds === 'number' && Number.isFinite(value.seconds) ? value.seconds : undefined,
                pieces: readPieces(value.pieces),
            };
        }
    } catch {
        return null;
    }
    return null;
}
