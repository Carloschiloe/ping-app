import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Session } from '@supabase/supabase-js';
import type { AuthProfile } from '../context/AuthContext';
import { SESSION_KEY } from '../lib/supabase';

// Who was using Vorian on this phone, so it opens on their chats without
// waiting for the internet. The session stays in the phone's safe, where the
// library keeps it; here it is only read. The profile copy goes when they
// leave the account.

const profileKey = (userId: string) => `vorian.profile:${userId}`;

export async function readSavedSession(): Promise<Session | null> {
    try {
        const session = JSON.parse((await SecureStore.getItemAsync(SESSION_KEY)) ?? 'null');
        return session?.access_token && session.refresh_token && typeof session.user?.id === 'string' ? session : null;
    } catch {
        return null;
    }
}

/** Only an account that already has its name: anything else waits for the server. */
export async function readSavedAccount(): Promise<{ session: Session; profile: AuthProfile } | null> {
    const session = await readSavedSession();
    if (!session) return null;
    try {
        const profile = JSON.parse((await AsyncStorage.getItem(profileKey(session.user.id))) ?? 'null') as AuthProfile | null;
        return profile?.id === session.user.id && profile.full_name?.trim() ? { session, profile } : null;
    } catch {
        return null;
    }
}

export function saveProfile(userId: string, profile: AuthProfile | null): void {
    if (!profile) forgetSavedProfile(userId);
    else void AsyncStorage.setItem(profileKey(userId), JSON.stringify(profile)).catch(() => undefined);
}

export function forgetSavedProfile(userId: string): void {
    void AsyncStorage.removeItem(profileKey(userId)).catch(() => undefined);
}
