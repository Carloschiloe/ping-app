// What to do when the person touches a notice on the phone (the notice itself
// or one of its buttons). Kept apart from the phone's modules to test it.

/** How long after it was sent a call notice can still ring. */
export const CALL_NOTICE_FRESH_MS = 60_000;

export type NoticeAction =
    | { do: 'ring' | 'accept' | 'reject' }
    | { do: 'assistant' }
    | { do: 'chat'; conversationId: string }
    | { do: 'commitments' }
    | { do: 'nothing' };

/** iOS has given this in seconds and Android in milliseconds. */
const toMs = (date: unknown) => (typeof date === 'number' && Number.isFinite(date) ? (date < 1e12 ? date * 1000 : date) : null);

export function noticeAction(data: any, actionIdentifier: string | undefined, sentAt: unknown, now = Date.now()): NoticeAction {
    const conversationId = typeof data?.conversationId === 'string' && data.conversationId ? data.conversationId : null;
    if (data?.type === 'incoming_call') {
        if (!conversationId) return { do: 'nothing' };
        const sent = toMs(sentAt);
        const over = sent !== null && now - sent > CALL_NOTICE_FRESH_MS;
        if (actionIdentifier === 'reject') return { do: over ? 'nothing' : 'reject' };
        // The call ended long ago: ringing again would be for nobody. Its chat is what helps.
        if (over) return { do: 'chat', conversationId };
        return { do: actionIdentifier === 'accept' ? 'accept' : 'ring' };
    }
    if (data?.type === 'ping_assistant') return { do: 'assistant' };
    if (conversationId) return { do: 'chat', conversationId };
    if (data?.commitmentId) return { do: 'commitments' };
    return { do: 'nothing' };
}

/** The same touch can arrive twice (live, and again as "the last one" when the app restarts its setup). */
export function createOnce() {
    const seen = new Set<string>();
    return (id: string | undefined | null): boolean => {
        if (!id) return true;
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
    };
}
