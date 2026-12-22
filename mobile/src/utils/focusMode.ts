import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';

// «Modo foco». The server knows until when, because with Vorian closed only
// the server can hold a notice back. This phone keeps a copy so the app is
// also quiet while open.

const key = (userId: string) => `ping.focus.v2:${userId}`;

let owner: string | null = null;
let until: number | null = null;
// A slow answer from the server must not undo a newer choice.
let change = 0;

export function focusUntil(): number | null {
    return until && until > Date.now() ? until : null;
}

async function keep(userId: string, value: string | null): Promise<void> {
    owner = userId;
    const time = value ? Date.parse(value) : NaN;
    until = Number.isFinite(time) ? time : null;
    try {
        if (until) await AsyncStorage.setItem(key(userId), new Date(until).toISOString());
        else await AsyncStorage.removeItem(key(userId));
    } catch {
        // It still holds until the app closes; the server has it.
    }
}

export async function loadFocus(userId: string): Promise<number | null> {
    const mine = ++change;
    if (owner !== userId) { owner = userId; until = null; }
    const saved = await AsyncStorage.getItem(key(userId)).catch(() => null);
    if (mine !== change) return focusUntil();
    if (saved) until = Date.parse(saved) || null;
    try {
        const answer: any = await apiClient.get('/push/focus');
        if (mine === change) await keep(userId, answer?.until ?? null);
    } catch {
        // Offline: what this phone remembers.
    }
    return focusUntil();
}

/** Zero minutes turns it off. Throws if the server did not save it. */
export async function setFocusMinutes(userId: string, minutes: number): Promise<number | null> {
    ++change;
    const answer: any = await apiClient.post('/push/focus', { minutes });
    if (minutes > 0 && !answer?.until) throw new Error('Focus not saved');
    ++change;
    await keep(userId, minutes > 0 ? answer.until : null);
    return focusUntil();
}

/** What other people send waits quietly; calls, the summary and my own reminders do not. */
export function isQuietedByFocus(data: any): boolean {
    if (!focusUntil() || !data) return false;
    if (typeof data.type === 'string') return /^(commitment|operation)_/.test(data.type);
    return !!data.conversationId;
}

export function focusLabel(end: number): string {
    const minutes = Math.max(1, Math.ceil((end - Date.now()) / 60_000));
    if (minutes < 60) return `${minutes} min`;
    return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
}
