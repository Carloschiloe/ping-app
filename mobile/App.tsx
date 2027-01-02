import { registerRootComponent } from 'expo';
import React, { useEffect, useState, useRef } from 'react';
import { AppNavigator } from './src/navigation';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { useAccountQueryClient, usePersistedChats } from './src/utils/queryCache';
import { QueryClientProvider, focusManager, onlineManager, useQueryClient } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppState, AppStateStatus } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ConnectionNotice } from './src/components/ConnectionNotice';
import { ErrorScreen } from './src/components/ErrorScreen';
import { UpdateNotice } from './src/components/UpdateNotice';
import LockScreen from './src/components/LockScreen';
import NetInfo from '@react-native-community/netinfo';
import { useDesignFonts } from './src/design/typography';
import { loadLook, useLook } from './src/design/lookChoice';
import { ConfirmHost } from './src/design/ConfirmDialog';
import { installCrashReporter } from './src/utils/appTelemetry';

installCrashReporter();

export default function App() {
    const fontsLoaded = useDesignFonts();
    const [lookReady, setLookReady] = useState(false);
    useEffect(() => { void loadLook().finally(() => setLookReady(true)); }, []);
    if (!lookReady) return null;
    if (!fontsLoaded) return null;
    return (
        <SafeAreaProvider>
            <AuthProvider>
                <AccountQueries />
            </AuthProvider>
        </SafeAreaProvider>
    );
}

function AccountQueries() {
    const { user } = useAuth();
    const look = useLook();
    const client = useAccountQueryClient(user?.id);
    return (
        <QueryClientProvider client={client}>
            <ErrorScreen>
                <AppContent />
            </ErrorScreen>
            <React.Fragment key={`${user?.id ?? 'signed-out'}:${look}`}>
                <ConfirmHost />
            </React.Fragment>
        </QueryClientProvider>
    );
}

const AppContent = () => {
    const appQueryClient = useQueryClient();
    const { user } = useAuth();
    const look = useLook();
    usePersistedChats(user?.id);
    // null until it is known: the chats are never shown before their lock.
    const [isLocked, setIsLocked] = useState<boolean | null>(null);
    const appState = useRef(AppState.currentState);

    useEffect(() => {
        let wasOnline = true;
        const unsubscribe = NetInfo.addEventListener(state => {
            const isOnline = state.isConnected === true && state.isInternetReachable !== false;
            onlineManager.setOnline(isOnline);
            if (isOnline && !wasOnline) {
                void appQueryClient.invalidateQueries({ refetchType: 'active' });
            }
            wasOnline = isOnline;
        });
        return unsubscribe;
    }, [appQueryClient]);

    const handleUnlock = () => {
        setIsLocked(false);
    };

    useEffect(() => {
        const checkBiometricPreference = async (nextAppState: AppStateStatus) => {
            // Only trigger LockScreen when returning from true 'background' (user left the app).
            // Do NOT trigger on 'inactive', because OS-level modals like the FaceID/Fingerprint prompt 
            // put the app in 'inactive' state, which would cause an infinite loop!
            // Noted right away: after the refresh below, a quick exit and return
            // was taken as «never left» and came back unlocked.
            const before = appState.current;
            appState.current = nextAppState;
            if (before === 'background' && nextAppState === 'active') {
                const biometricEnabled = await AsyncStorage.getItem('ping_biometric_lock');
                if (biometricEnabled === 'true') {
                    setIsLocked(true);
                }
            }
            focusManager.setFocused(nextAppState === 'active');
            if (nextAppState === 'active') {
                await Promise.all([
                    appQueryClient.invalidateQueries({ queryKey: ['conversations'] }),
                    appQueryClient.invalidateQueries({ queryKey: ['conversation-messages'] }),
                ]);
            }
        };

        // Check on initial load
        AsyncStorage.getItem('ping_biometric_lock')
            .then(val => setIsLocked(locked => locked ?? val === 'true'))
            .catch(() => setIsLocked(locked => locked ?? false));

        const subscription = AppState.addEventListener('change', checkBiometricPreference);
        return () => subscription.remove();
    }, [appQueryClient]);

    if (isLocked === null) return null;
    return (
        <>
            <AppNavigator />
            <ConnectionNotice />
            <UpdateNotice locked={isLocked} />
            {/* SDK 57: expo-status-bar ya no acepta backgroundColor (Android es edge-to-edge por defecto ahora) -- sólo el estilo de contenido sigue siendo configurable. */}
            <StatusBar style={look === 'dark' ? 'light' : 'dark'} />
            {isLocked && <LockScreen onUnlock={handleUnlock} />}
        </>
    );
};

registerRootComponent(App);
