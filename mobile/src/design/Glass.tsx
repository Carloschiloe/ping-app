import React, { createContext, useContext, useRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { ChatAurora, Silk } from './Silk';
import { colors, currentLook, night as nightColors, themed } from './tokens';

// On Android a blur needs to know which view it blurs. The silk background
// is that view; every Glass under it reads it from here.
const BlurTargetContext = createContext<React.RefObject<View | null> | null>(null);

// Glass inside a place that is always dark (voice, calls, driving) stays dark.
const NightContext = createContext(false);

export function GlassBackdrop({ children, moving = false, calm = false, chat = false, night = false }: { children: React.ReactNode; moving?: boolean; calm?: boolean; chat?: boolean; night?: boolean }) {
    const dark = night || currentLook() === 'dark';
    const target = useRef<View | null>(null);
    return (
        <View style={[styles.root, night && styles.rootNight]}>
            {/* The phone's own buttons and clock contrast with what is behind them. */}
            <NavigationBar style={dark ? 'light' : 'dark'} />
            <StatusBar style={dark ? 'light' : 'dark'} />
            <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
                {chat ? <ChatAurora dark={dark} /> : <Silk moving={moving} calm={calm} dark={dark} />}
            </BlurTargetView>
            <NightContext.Provider value={night}>
                <BlurTargetContext.Provider value={target}>{children}</BlurTargetContext.Provider>
            </NightContext.Provider>
        </View>
    );
}

type GlassProps = {
    children?: React.ReactNode;
    style?: StyleProp<ViewStyle>;
    intensity?: number;
    tint?: string;
};

// Frosted glass with a thin bright edge.
export function Glass({ children, style, intensity = 45, tint }: GlassProps) {
    const night = useContext(NightContext);
    const palette = night ? nightColors : colors;
    const dark = night || currentLook() === 'dark';
    const target = useContext(BlurTargetContext);
    const canBlur = Platform.OS === 'ios' || !!target;
    return (
        <View style={[styles.shell, night && styles.shellNight, style]}>
            {canBlur ? (
                <BlurView
                    tint={dark ? 'dark' : 'light'}
                    intensity={intensity}
                    blurTarget={target ?? undefined}
                    blurMethod="dimezisBlurViewSdk31Plus"
                    style={StyleSheet.absoluteFill}
                />
            ) : null}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: canBlur ? tint ?? palette.glassTint : palette.glassFallback }]} />
            {children}
        </View>
    );
}

const styles = themed(() => StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    rootNight: { backgroundColor: nightColors.ink },
    shellNight: { borderColor: nightColors.glassBorder },
    shell: {
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.glassBorder,
    },
}));
