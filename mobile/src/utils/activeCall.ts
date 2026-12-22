// The call this phone is in. When another call is accepted, the first one is
// left properly: two calls at once would leave the first microphone open.

let leave: (() => Promise<void>) | null = null;

export function setActiveCall(next: () => Promise<void>): () => void {
    leave = next;
    return () => { if (leave === next) leave = null; };
}

/** Leaves the current call, if any. Never holds the new one back for long. */
export async function leaveActiveCall(maxWaitMs = 8_000): Promise<void> {
    const current = leave;
    if (!current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
        current().catch(() => undefined),
        new Promise<void>((resolve) => { timer = setTimeout(resolve, maxWaitMs); }),
    ]);
    clearTimeout(timer);
}
