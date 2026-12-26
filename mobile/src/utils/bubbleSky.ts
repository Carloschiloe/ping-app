// The light is as tall as the screen, so this many points are a change of color
// nobody can see. Moving it less often leaves the phone free to scroll.
export const LIGHT_STEP = 16;

// Where to put the light inside a bubble so that it lines up with the screen.
// `origin`: the bubble's place on the screen when the chat has not scrolled. The
// list is upside down, so scrolling takes a bubble further down. A bubble out of
// sight always gets the same answer, and costs nothing while it stays there.
export function lightShift(origin: number | null, scroll: number, height: number): number {
    'worklet';
    if (origin === null || !Number.isFinite(origin + scroll)) return -height / 2;
    const top = Math.max(-LIGHT_STEP * 4, Math.min(height, origin + scroll));
    return -Math.round(top / LIGHT_STEP) * LIGHT_STEP;
}
