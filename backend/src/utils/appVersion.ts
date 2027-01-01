/** Since 1.0.10 the phone's own app rings for a call, so it can also be told to stop. */
const RINGS_SINCE = [1, 0, 10];

export function ringsByItself(version: string | null | undefined): boolean {
    const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '');
    if (!match) return false;
    for (let i = 0; i < RINGS_SINCE.length; i++) {
        const part = Number(match[i + 1]);
        if (part !== RINGS_SINCE[i]) return part > RINGS_SINCE[i];
    }
    return true;
}
