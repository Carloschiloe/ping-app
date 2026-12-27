import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState } from 'react-native';

const ExpoSecureStoreAdapter = {
    getItem: (key: string) => {
        return SecureStore.getItemAsync(key);
    },
    setItem: (key: string, value: string) => {
        return SecureStore.setItemAsync(key, value);
    },
    removeItem: (key: string) => {
        return SecureStore.deleteItemAsync(key);
    },
};

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'YOUR_SUPABASE_URL';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY';

if ((!process.env.EXPO_PUBLIC_SUPABASE_URL || !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY) && !__DEV__) {
    throw new Error('Supabase environment variables are required in production');
}

// Where the session is kept on this phone. The library's own name for it,
// written out because savedAccount.ts reads it too.
export const SESSION_KEY = `sb-${new URL(supabaseUrl.startsWith('http') ? supabaseUrl : 'http://localhost').hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
        storage: ExpoSecureStoreAdapter as any,
        storageKey: SESSION_KEY,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
    },
});

// Driving mode keeps working with the screen locked, so the session must
// keep renewing itself there too.
let keptAlive = false;
export function setSessionKeptAlive(on: boolean): void {
    keptAlive = on;
    if (on) supabase.auth.startAutoRefresh();
    else if (AppState.currentState !== 'active') supabase.auth.stopAutoRefresh();
}

AppState.addEventListener('change', (state) => {
    if (state === 'active' || keptAlive) {
        supabase.auth.startAutoRefresh();
    } else {
        supabase.auth.stopAutoRefresh();
    }
});
