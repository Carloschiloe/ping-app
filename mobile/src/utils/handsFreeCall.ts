// A call asked for by voice while driving. Driving mode waits here until the
// call is over, so it keeps the car's sound and says nothing in the middle.

export type HandsFreeCall = {
    conversationId: string;
    otherUser: any;
    isGroup: boolean;
    groupName: string | null;
    type: 'voice' | 'video';
    handsFree: true;
    /** The car's speakers and microphone are already in use for this. */
    throughCar: boolean;
};
export type CallOutcome = 'done' | 'no_answer' | 'not_opened';

let open: ((call: HandsFreeCall) => boolean) | null = null;
let current: { opened: boolean; finish(outcome: CallOutcome): void } | null = null;

/** The app's navigation says how to open the call screen. */
export function setCallOpener(next: (call: HandsFreeCall) => boolean): () => void {
    open = next;
    return () => { if (open === next) open = null; };
}

type Clock = { later(run: () => void, ms: number): any; cancel(handle: any): void };

/** Opens the call; resolves when it is over. */
export function placeHandsFreeCall(call: HandsFreeCall, clock: Clock, openWithinMs = 6000): Promise<CallOutcome> {
    if (current) return Promise.resolve('not_opened');
    return new Promise((resolve) => {
        const mine = {
            opened: false,
            finish(outcome: CallOutcome) {
                if (current !== mine) return;
                current = null;
                clock.cancel(timer);
                resolve(outcome);
            },
        };
        current = mine;
        const timer = clock.later(() => { if (!mine.opened) mine.finish('not_opened'); }, openWithinMs);
        let ok = false;
        try { ok = open?.(call) ?? false; } catch { /* the screens are not ready */ }
        if (!ok) mine.finish('not_opened');
    });
}

/** The call screen is up. The function it gets back says the call is over. */
export function handsFreeCallOpened(): (outcome: CallOutcome) => void {
    const mine = current;
    if (mine) mine.opened = true;
    return (outcome) => mine?.finish(outcome);
}
