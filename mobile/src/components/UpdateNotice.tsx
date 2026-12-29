import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text } from 'react-native';
import * as Updates from 'expo-updates';
import Reanimated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { isMicBusy, onMicBusyChange } from '../utils/micBusy';

const LOOK_AGAIN_MS = 5 * 60_000;
const ABOVE_BARS = 108;

// An improvement used to wait for the app to be closed completely, twice, and
// driving mode keeps the app alive. Now it is looked for on opening and on
// coming back, and one tap puts it on. Never during a call, the voice or a drive.
export function UpdateNotice() {
    const insets = useSafeAreaInsets();
    const [ready, setReady] = useState(false);
    const [applying, setApplying] = useState(false);
    const lookedAt = useRef(0);
    const micBusy = useSyncExternalStore(onMicBusyChange, isMicBusy);

    useEffect(() => {
        if (__DEV__ || !Updates.isEnabled) return;
        let gone = false;
        const look = async () => {
            if (Date.now() - lookedAt.current < LOOK_AGAIN_MS) return;
            lookedAt.current = Date.now();
            try {
                const found = await Updates.checkForUpdateAsync();
                if (!found.isAvailable) return;
                await Updates.fetchUpdateAsync();
                if (!gone) setReady(true);
            } catch {
                // No connection: it looks again next time.
                lookedAt.current = 0;
            }
        };
        void look();
        const front = AppState.addEventListener('change', (state) => { if (state === 'active') void look(); });
        return () => { gone = true; front.remove(); };
    }, []);

    if (!ready || micBusy) return null;
    const apply = async () => {
        setApplying(true);
        try { await Updates.reloadAsync(); } catch { setApplying(false); }
    };
    return (
        <Reanimated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(220)} pointerEvents="box-none" style={[styles.place, { bottom: Math.max(insets.bottom, 12) + ABOVE_BARS }]}>
            <Pressable onPress={apply} disabled={applying} style={styles.pill} accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel="Hay una mejora de Vorian. Toca para actualizar">
                <Ionicons name="sparkles-outline" size={17} color={colors.accent} />
                <Text style={styles.text}>{applying ? 'Actualizando…' : 'Hay una mejora · Actualizar'}</Text>
            </Pressable>
        </Reanimated.View>
    );
}

const styles = themed(() => StyleSheet.create({
    place: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 51 },
    pill: {
        flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: space.lg, borderRadius: radius.full,
        backgroundColor: colors.surfaceSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    text: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
}));
