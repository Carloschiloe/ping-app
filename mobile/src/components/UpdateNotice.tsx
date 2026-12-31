import React, { useEffect, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import Reanimated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { UpdateCard } from './UpdateCard';
import { navigationRef } from '../navigation';
import { isMicBusy, onMicBusyChange } from '../utils/micBusy';
import { appUpdate, applyUpdate, onAppUpdateChange, postponeUpdate, watchForUpdates } from '../utils/appUpdate';
import { updateNoticeFor } from '../utils/updateNoticePlace';

const ABOVE_BARS = 108;

const onRouteChange = (listener: () => void) => navigationRef.addListener('state', listener);
const currentRoute = () => (navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined);

// There is a newer Vorian: said plainly on opening. Never during a call, the
// voice or a drive, nor over what is being written; there, a small reminder.
export function UpdateNotice({ locked }: { locked: boolean }) {
    const insets = useSafeAreaInsets();
    const micBusy = useSyncExternalStore(onMicBusyChange, isMicBusy);
    const route = useSyncExternalStore(onRouteChange, currentRoute);
    const { state, postponed, applying } = useSyncExternalStore(onAppUpdateChange, appUpdate);

    useEffect(watchForUpdates, []);

    const place = updateNoticeFor({ ready: state === 'ready', locked, micBusy, route, postponed });
    if (!place) return null;
    const apply = () => { void applyUpdate(); };

    if (place === 'reminder') return (
        <Reanimated.View entering={FadeInDown.duration(220)} exiting={FadeOutDown.duration(220)} pointerEvents="box-none" style={[styles.place, { bottom: Math.max(insets.bottom, 12) + ABOVE_BARS }]}>
            <Pressable onPress={apply} disabled={applying} style={styles.pill} accessibilityRole="button" accessibilityLiveRegion="polite" accessibilityLabel="Hay una actualización de Vorian. Toca para actualizar">
                <Ionicons name="sparkles-outline" size={17} color={colors.accent} />
                <Text style={styles.text}>{applying ? 'Actualizando…' : 'Actualizar Vorian'}</Text>
            </Pressable>
        </Reanimated.View>
    );
    return <UpdateCard applying={applying} onApply={apply} onLater={postponeUpdate} />;
}

const styles = themed(() => StyleSheet.create({
    place: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 51 },
    pill: {
        flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: space.lg, borderRadius: radius.full,
        backgroundColor: colors.surfaceSolid, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    text: { fontFamily: fonts.semibold, fontSize: 14, color: colors.text },
}));
