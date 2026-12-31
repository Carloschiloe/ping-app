import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import Reanimated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { API_URL } from '../api/client';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { getBackendHealthUrl } from '../utils/backendHealth';

const HEALTH_URL = getBackendHealthUrl(API_URL);
const HEALTH_TIMEOUT_MS = 20_000;
// While all is well a look a minute is enough (the phone says at once when it
// loses the network); with trouble, more often, to notice when it is over.
const LOOK_WELL_MS = 60_000;
const LOOK_TROUBLE_MS = 15_000;
// A blink of the network is not news.
const SETTLED_MS = 1_200;
const SHOWN_MS = 4_000;
// Clear of the bar for writing and of the tabs; at the top it covered names.
const ABOVE_BARS = 108;

type Connection = 'connected' | 'waking' | 'offline';
let connection: Connection = 'connected';
const listeners = new Set<() => void>();
function setConnection(next: Connection): void {
    if (next === connection) return;
    connection = next;
    listeners.forEach((listener) => listener());
}
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

// A screen in front that says it by itself does not need the floating notice.
let saidByScreen = false;

/** How Vorian reaches its server. `saysIt`: this screen is in front and shows it. */
export function useConnection(saysIt = false): Connection {
    useEffect(() => {
        if (!saysIt) return;
        saidByScreen = true;
        listeners.forEach((listener) => listener());
        return () => { saidByScreen = false; listeners.forEach((listener) => listener()); };
    }, [saysIt]);
    return useSyncExternalStore(subscribe, () => connection);
}

function useServerWatch(): () => void {
    const checking = useRef(false);
    const failures = useRef(0);
    const reached = useRef(false);
    const request = useRef<AbortController | null>(null);

    const check = useCallback(async () => {
        if (checking.current) return;
        checking.current = true;
        const controller = new AbortController();
        request.current = controller;
        const waking = setTimeout(() => { if (!reached.current && failures.current === 0) setConnection('waking'); }, 2_000);
        // The server may take a few seconds to wake up: that is not an outage.
        const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
        try {
            const res = await fetch(HEALTH_URL, { signal: controller.signal, headers: { Accept: 'application/json' } });
            if (!res.ok) throw new Error(`Health check returned ${res.status}`);
            failures.current = 0;
            reached.current = true;
            setConnection('connected');
        } catch (error: any) {
            failures.current += 1;
            setConnection(failures.current >= 3 ? 'offline' : 'waking');
            const details = { name: error?.name || 'NetworkError', message: error?.message || 'Request failed', attempts: failures.current };
            // The first two are expected while the network changes.
            if (failures.current >= 3) console.warn('[Backend health] Check failed', details);
            else console.info('[Backend health] Temporary check failure; retrying', details);
        } finally {
            clearTimeout(waking);
            clearTimeout(timeout);
            if (request.current === controller) request.current = null;
            checking.current = false;
        }
    }, []);

    useEffect(() => {
        const first = setTimeout(() => { void check(); }, 0);
        let last = Date.now();
        const timer = setInterval(() => {
            if (connection === 'connected' && Date.now() - last < LOOK_WELL_MS) return;
            last = Date.now();
            void check();
        }, LOOK_TROUBLE_MS);
        const front = AppState.addEventListener('change', (state) => { if (state === 'active') void check(); });
        const network = NetInfo.addEventListener((state) => {
            // Null is «not known yet», as it is for a moment on opening.
            if (state.isConnected === false || state.isInternetReachable === false) {
                request.current?.abort();
                failures.current = 3;
                setConnection('offline');
                return;
            }
            void check();
        });
        return () => {
            clearTimeout(first);
            clearInterval(timer);
            front.remove();
            network();
        };
    }, [check]);

    return check;
}

// Says once that there is no connection and leaves. It floats: whatever the
// person was looking at stays exactly where it was.
export function ConnectionNotice() {
    const insets = useSafeAreaInsets();
    const retry = useServerWatch();
    const offline = useConnection() === 'offline';
    const said = useSyncExternalStore(subscribe, () => saidByScreen);
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (!offline) { setShown(false); return; }
        const show = setTimeout(() => setShown(true), SETTLED_MS);
        const hide = setTimeout(() => setShown(false), SETTLED_MS + SHOWN_MS);
        return () => { clearTimeout(show); clearTimeout(hide); };
    }, [offline]);
    if (!shown || said) return null;
    return (
        <Reanimated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(220)} pointerEvents="box-none" style={[styles.place, { bottom: Math.max(insets.bottom, 12) + ABOVE_BARS }]}>
            <Pressable
                onPress={retry}
                style={styles.pill}
                accessibilityRole="button"
                accessibilityLiveRegion="polite"
                accessibilityLabel="Sin conexión. Toca para reintentar"
            >
                <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
                <Text style={styles.text}>Sin conexión</Text>
            </Pressable>
        </Reanimated.View>
    );
}

const styles = themed(() => StyleSheet.create({
    place: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
    pill: {
        flexDirection: 'row', alignItems: 'center', gap: 7, height: 36, paddingHorizontal: space.lg, borderRadius: radius.full,
        backgroundColor: colors.surfaceSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    text: { fontFamily: fonts.semibold, fontSize: 13.5, color: colors.text },
}));
