import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiClient } from '../api/client';
import { supabase } from '../lib/supabase';

const TOKEN_KEY = 'vorian.pushToken';

/** The address the notices use to reach this phone, to give it back on leaving. */
export const rememberPushToken = (token: string) => AsyncStorage.setItem(TOKEN_KEY, token).catch(() => undefined);

/**
 * Leaves the account on this phone. First the phone stops receiving this
 * person's notices (it needs the session, so it goes before). Says whether it
 * was done: without internet the session stays open.
 */
export async function signOutHere(): Promise<boolean> {
    try {
        const token = await AsyncStorage.getItem(TOKEN_KEY);
        if (token) await apiClient.post('/push/token/forget', { token }, {}, { timeoutMs: 5_000 });
    } catch { /* leaving matters more; the next account to sign in here takes the phone over */ }
    const { error } = await supabase.auth.signOut().catch((failure: unknown) => ({ error: failure }));
    return !error;
}
