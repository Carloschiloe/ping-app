import AsyncStorage from '@react-native-async-storage/async-storage';

// A local reminder, never authority to issue another deletion request.
export const REMINDER_TTL_MS = 24 * 60 * 60 * 1000;
const key = (owner: string) => 'vorian.pending-deletion.v1:' + owner;

export async function saveDeletionReminder(owner: string, expiresAt: number): Promise<void> {
    if (!owner) return;
    try {
        await AsyncStorage.setItem(key(owner), String(expiresAt));
    } catch { /* A storage failure must not block manual retry. */ }
}

export async function clearDeletionReminder(owner: string): Promise<void> {
    if (!owner) return;
    try {
        await AsyncStorage.removeItem(key(owner));
    } catch { /* The timestamp is also checked on every read. */ }
}

export async function readDeletionReminder(owner: string): Promise<number | null> {
    if (!owner) return null;
    try {
        const value = await AsyncStorage.getItem(key(owner));
        if (value === null) return null;
        const expiresAt = Number(value);
        const remaining = expiresAt - Date.now();
        if (Number.isSafeInteger(expiresAt) && remaining > 0 && remaining <= REMINDER_TTL_MS) return expiresAt;
        await clearDeletionReminder(owner);
    } catch { /* Without a verified timestamp, require the normal flow. */ }
    return null;
}
