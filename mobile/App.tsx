import { registerRootComponent } from 'expo';
import React, { useCallback, useEffect, useState, useRef } from 'react';
import { AppNavigator } from './src/navigation';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import { useAccountQueryClient, usePersistedChats } from './src/utils/queryCache';
import { QueryClientProvider, focusManager, onlineManager, useQueryClient } from '@tanstack/react-query';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Text, StyleSheet, AppState, AppStateStatus, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import LockScreen from './src/components/LockScreen';
import NetInfo from '@react-native-community/netinfo';
import { API_URL } from './src/api/client';
import { getBackendHealthUrl } from './src/utils/backendHealth';
import { colors, space, themed } from './src/design/tokens';
import { fonts, useDesignFonts } from './src/design/typography';
import { loadLook, useLook } from './src/design/lookChoice';
import { ConfirmHost } from './src/design/ConfirmDialog';
import { installCrashReporter } from './src/utils/appTelemetry';

installCrashReporter();

const BACKEND_HEALTH_URL = getBackendHealthUrl(API_URL);
const BACKEND_HEALTH_TIMEOUT_MS = 20_000;

const BackendBanner = () => {
    const insets = useSafeAreaInsets();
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
            style={[styles.banner, { paddingTop: insets.top + space.sm }]}
            onPress={checkHealth}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Reintentar conexión con Vorian"
        >
            <Ionicons
                name={isOffline ? 'cloud-offline-outline' : 'sync-outline'}
                size={22}
                color={isOffline ? colors.danger : colors.accentBright}
            />
            <View style={styles.bannerBody}>
                <Text style={styles.bannerTitle}>
                    {isOffline ? 'Sin conexión con Vorian' : 'Conectando con Vorian…'}
                </Text>
                <Text style={styles.bannerText}>
                    {isOffline
                        ? 'Seguimos intentando. Toca aquí para probar ahora.'
                        : 'Puede tardar unos segundos.'}
                </Text>
            </View>
        </TouchableOpacity>
    );
};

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
            <AppContent />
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
            <BackendBanner />
            <AppNavigator />
            {/* SDK 57: expo-status-bar ya no acepta backgroundColor (Android es edge-to-edge por defecto ahora) -- sólo el estilo de contenido sigue siendo configurable. */}
            <StatusBar style={look === 'dark' ? 'light' : 'dark'} />
            {isLocked && <LockScreen onUnlock={handleUnlock} />}
        </>
    );
};

const styles = themed(() => StyleSheet.create({
    banner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingBottom: space.md,
        paddingHorizontal: space.xl,
        backgroundColor: colors.surfaceSolid,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.glassEdge,
    },
    bannerBody: { flex: 1 },
    bannerTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
    bannerText: { fontFamily: fonts.regular, fontSize: 12.5, color: colors.textSoft, marginTop: 2 },
}));

registerRootComponent(App);
