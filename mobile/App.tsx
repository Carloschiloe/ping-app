import { registerRootComponent } from 'expo';
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { AppNavigator } from './src/navigation';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { useAccountQueryClient, usePersistedChats } from './src/utils/queryCache';
import { QueryClientProvider, focusManager, onlineManager, useQueryClient } from '@tanstack/react-query';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Text, StyleSheet, AppState, AppStateStatus, TouchableOpacity } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LockScreen from './src/components/LockScreen';
import NetInfo from '@react-native-community/netinfo';
import { API_URL } from './src/api/client';
import { getBackendHealthUrl } from './src/utils/backendHealth';
import { useDesignFonts } from './src/design/typography';
import { ConfirmHost } from './src/design/ConfirmDialog';
import { installCrashReporter } from './src/utils/appTelemetry';

installCrashReporter();

const BACKEND_HEALTH_URL = getBackendHealthUrl(API_URL);
const BACKEND_HEALTH_TIMEOUT_MS = 20_000;

const BackendBanner = () => {
    const [status, setStatus] = useState<'checking' | 'waking' | 'connected' | 'offline'>('checking');
    const checkingRef = useRef(false);
    const failuresRef = useRef(0);
    const controllerRef = useRef<AbortController | null>(null);

    const checkHealth = useCallback(async () => {
        if (checkingRef.current) return;
        checkingRef.current = true;
        const controller = new AbortController();
        controllerRef.current = controller;
        const wakingTimer = setTimeout(() => {
            setStatus(current => current === 'connected' ? current : 'waking');
        }, 2_000);
        // Render may need a few seconds to wake the production instance from
        // sleep. The banner already exposes "Conectando" after 2s, so give
        // the liveness request enough time before classifying that wake-up as
        // an outage.
        const timeout = setTimeout(() => controller.abort(), BACKEND_HEALTH_TIMEOUT_MS);

        try {
            const res = await fetch(BACKEND_HEALTH_URL, {
                signal: controller.signal,
                headers: { Accept: 'application/json' },
            });
            if (!res.ok) throw new Error(`Health check returned ${res.status}`);
            failuresRef.current = 0;
            setStatus('connected');
        } catch (error: any) {
            failuresRef.current += 1;
            setStatus(failuresRef.current >= 3 ? 'offline' : 'waking');
            const details = {
                name: error?.name || 'NetworkError',
                message: error?.message || 'Request failed',
                attempts: failuresRef.current,
            };
            // The first two failures are expected while a free Render
            // instance wakes up or the device changes networks. Avoid noisy
            // LogBox warnings for those retries; preserve a warning once the
            // app has actually crossed the offline threshold.
            if (failuresRef.current >= 3) console.warn('[Backend health] Check failed', details);
            else console.info('[Backend health] Temporary check failure; retrying', details);
        } finally {
            clearTimeout(wakingTimer);
            clearTimeout(timeout);
            if (controllerRef.current === controller) controllerRef.current = null;
            checkingRef.current = false;
        }
    }, []);

    useEffect(() => {
        const initialCheck = setTimeout(() => {
            void checkHealth();
        }, 0);
        const timer = setInterval(checkHealth, 15_000);
        const subscription = AppState.addEventListener('change', nextState => {
            if (nextState === 'active') checkHealth();
        });
        const networkSubscription = NetInfo.addEventListener(state => {
            const online = state.isConnected === true && state.isInternetReachable !== false;
            if (!online) {
                controllerRef.current?.abort();
                failuresRef.current = 3;
                setStatus('offline');
                return;
            }
            checkHealth();
        });
        return () => {
            clearTimeout(initialCheck);
            clearInterval(timer);
            subscription.remove();
            networkSubscription();
        };
    }, [checkHealth]);

    if (status === 'checking' || status === 'connected') return null;
    const isOffline = status === 'offline';

    return (
        <TouchableOpacity
            style={[styles.banner, isOffline ? styles.bannerOffline : styles.bannerWaking]}
            onPress={checkHealth}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Reintentar conexión con Vorian"
        >
            <Text style={styles.bannerTitle}>
                {isOffline ? 'Sin conexión con Vorian' : 'Conectando con Vorian…'}
            </Text>
            <Text style={styles.bannerText}>
                {isOffline
                    ? 'Reintentamos automáticamente. Toca aquí para intentar ahora.'
                    : 'Vorian está reconectando; puede tardar unos segundos.'}
            </Text>
        </TouchableOpacity>
    );
};

export default function App() {
    const fontsLoaded = useDesignFonts();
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
    const client = useAccountQueryClient(user?.id);
    return (
        <QueryClientProvider client={client}>
            <AppContent />
            <React.Fragment key={user?.id ?? 'signed-out'}>
                <ConfirmHost />
            </React.Fragment>
        </QueryClientProvider>
    );
}

const AppContent = () => {
    const appQueryClient = useQueryClient();
    const { user } = useAuth();
    usePersistedChats(user?.id);
    const [isLocked, setIsLocked] = useState(false);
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
        AsyncStorage.getItem('ping_biometric_lock').then(val => {
            if (val === 'true') setIsLocked(true);
        });

        const subscription = AppState.addEventListener('change', checkBiometricPreference);
        return () => subscription.remove();
    }, [appQueryClient]);

    return (
        <>
            <BackendBanner />
            <AppNavigator />
            {/* SDK 57: expo-status-bar ya no acepta backgroundColor (Android es edge-to-edge por defecto ahora) -- sólo el estilo de contenido sigue siendo configurable. */}
            <StatusBar style="light" />
            {isLocked && <LockScreen onUnlock={handleUnlock} />}
        </>
    );
};

const styles = StyleSheet.create({
    banner: {
        paddingTop: 48,
        paddingBottom: 16,
        paddingHorizontal: 16,
        alignItems: 'center',
    },
    bannerWaking: {
        backgroundColor: '#3346e8',
    },
    bannerOffline: {
        backgroundColor: '#dc2626',
    },
    bannerTitle: {
        color: 'white',
        fontWeight: 'bold',
        textAlign: 'center',
    },
    bannerText: {
        color: 'white',
        fontSize: 12,
        textAlign: 'center',
        marginTop: 4,
    },
});

registerRootComponent(App);
