import React, { createContext, useContext, useRef } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { NavigationBar } from 'expo-navigation-bar';
import { Silk } from './Silk';
import { colors } from './tokens';

// On Android a blur needs to know which view it blurs. The silk background
// is that view; every Glass under it reads it from here.
const BlurTargetContext = createContext<React.RefObject<View | null> | null>(null);

export function GlassBackdrop({ children, moving = false, calm = false }: { children: React.ReactNode; moving?: boolean; calm?: boolean }) {
    const target = useRef<View | null>(null);
    return (
        <View style={styles.root}>
            {/* Light buttons: the app is dark, so Android adds no pale strip behind them. */}
            <NavigationBar style="light" />
            <BlurTargetView ref={target} style={StyleSheet.absoluteFill}>
                <Silk moving={moving} calm={calm} />
            </BlurTargetView>
            <BlurTargetContext.Provider value={target}>{children}</BlurTargetContext.Provider>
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
export function Glass({ children, style, intensity = 45, tint = colors.glassTint }: GlassProps) {
    const target = useContext(BlurTargetContext);
    const canBlur = Platform.OS === 'ios' || !!target;
    return (
        <View style={[styles.shell, style]}>
            {canBlur ? (
                <BlurView
                    tint="dark"
                    intensity={intensity}
                    blurTarget={target ?? undefined}
                    blurMethod="dimezisBlurViewSdk31Plus"
                    style={StyleSheet.absoluteFill}
                />
            ) : null}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: canBlur ? tint : colors.glassFallback }]} />
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    shell: {
        overflow: 'hidden',
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.glassBorder,
    },
});
