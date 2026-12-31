// Vorian has one voice. The screen that talks can end up mounted twice (the
// morning alarm opening the app again over a copy still alive), and each one
// used to talk on its own: two voices at once. The newest one keeps the voice
// and the one before goes silent first.

let current: { replaced(): void } | null = null;

/** Takes the voice. Returns how to give it back, which says whether nobody newer has it. */
export function takeLiveVoice(replaced: () => void): () => boolean {
    const mine = { replaced };
    const before = current;
    current = mine;
    before?.replaced();
    return () => {
        if (current && current !== mine) return false;
        current = null;
        return true;
    };
}

/** Whoever is talking goes silent: something new is about to be said. */
export function quietLiveVoice(): void {
    const before = current;
    current = null;
    before?.replaced();
}

const SAME_BRIEFING_MS = 2 * 60_000;
let last: { owner: string; at: number; answer: Promise<string | undefined> } | null = null;

/** The day's summary, asked for once even if the alarm opens the app twice. */
export function briefingOnce(owner: string, ask: () => Promise<string | undefined>): Promise<string | undefined> {
    if (last && last.owner === owner && Date.now() - last.at < SAME_BRIEFING_MS) return last.answer;
    const answer = ask();
    const mine = { owner, at: Date.now(), answer };
    last = mine;
    answer.catch(() => { if (last === mine) last = null; });
    return answer;
}

/** The same summary again, while it is already being said. */
export const isRepeatedBriefing = (talking: boolean, openedAt: number | null, now = Date.now()) =>
    talking && openedAt !== null && now - openedAt < SAME_BRIEFING_MS;
