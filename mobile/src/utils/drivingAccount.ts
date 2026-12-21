// Auth can invalidate an active drive synchronously without importing audio modules.
let account: string | null = null;
let onExit: (() => void) | null = null;

export function setDrivingAccount(userId: string | null): void {
    if (account === userId) return;
    account = userId;
    const stop = onExit;
    onExit = null;
    stop?.();
}

export function isDrivingAccount(userId: string): boolean {
    return !!userId && userId === account;
}

export function onDrivingAccountExit(stop: () => void): () => void {
    onExit = stop;
    return () => { if (onExit === stop) onExit = null; };
}
