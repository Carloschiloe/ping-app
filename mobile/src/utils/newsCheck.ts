// Asking for the whole list of chats every few seconds, only to find nothing
// new, was most of what the app asked the server. Now it asks for a short mark
// of the newest messages, and the list only when that mark changes.

/** The whole list is read anyway once in this many checks (names, photos). */
const FULL_EVERY = 20;

export function createNewsCheck(readMark: () => Promise<string | null>) {
    let settled: string | null = null;
    let previous: string | null = null;
    let quiet = 0;
    return {
        /** False only when it is certain that nothing changed. */
        async worthLooking(): Promise<{ look: boolean; done(loaded: boolean): void }> {
            const mark = await readMark().catch(() => null);
            if (mark !== null && mark === settled && quiet < FULL_EVERY - 1) {
                quiet += 1;
                return { look: false, done: () => undefined };
            }
            return {
                look: true,
                // The list may be a copy a few seconds old: a new mark counts as
                // seen only after two lists read with it.
                done: (loaded) => {
                    if (!loaded || mark === null) { settled = null; previous = null; return; }
                    settled = mark === previous ? mark : null;
                    previous = mark;
                    quiet = 0;
                },
            };
        },
        reset() { settled = null; previous = null; quiet = 0; },
    };
}
