/**
 * Something that must end up done while the app is open, such as registering
 * this phone for notices: without it, calls never ring with the app closed.
 * It used to be tried once, at the start; without internet in that moment the
 * phone stayed unreachable until the app was opened again from nothing.
 *
 * `attempt` says whether it was done. `false` (the person has not given
 * permission) waits for the next `again`; an error is tried again on its own.
 */
export function keepTrying(attempt: (first: boolean) => Promise<boolean>, everyMs = 30_000) {
    let done = false;
    let busy = false;
    let first = true;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const again = async (): Promise<void> => {
        if (done || busy || stopped) return;
        busy = true;
        clearTimeout(timer);
        const isFirst = first;
        first = false;
        try {
            done = await attempt(isFirst);
        } catch {
            if (!stopped) timer = setTimeout(() => { void again(); }, everyMs);
        } finally {
            busy = false;
        }
    };

    return { again, stop: () => { stopped = true; clearTimeout(timer); } };
}
