// Who is using the microphone right now (the live voice, a call). Listening
// for "Hola Vorian" steps aside while any of them is.

const users = new Set<string>();
const listeners = new Set<(busy: boolean) => void>();

export function setMicBusy(who: string, busy: boolean): void {
    if (users.has(who) === busy) return;
    if (busy) users.add(who); else users.delete(who);
    listeners.forEach((listener) => listener(users.size > 0));
}

export const isMicBusy = () => users.size > 0;
/** Someone other than this one has the microphone. */
export const isMicBusyBesides = (who: string) => [...users].some((user) => user !== who);

export function onMicBusyChange(listener: (busy: boolean) => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
