import React, { createContext, useContext, useRef, useState, useSyncExternalStore } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { NavigationBar } from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { Depth } from './Depth';
import { onOrbLevel, orbLevel } from './orbPace';
import { colors, currentLook, gradients, night as nightColors, nightGradients, themed } from './tokens';

// What passes behind a frosted pane: the pane needs to know that view to blur it.
const BehindContext = createContext<React.RefObject<View | null> | null>(null);

const StageHeight = createContext(0);

// Glass inside a place that is always dark (voice, calls, driving) stays dark.
const NightContext = createContext(false);

// Blurring what moves means drawing it twice, every frame. On an ordinary phone
// that cost a third of the frames while scrolling (446 to 290, measured), so only
// the phones that have shown they have plenty to spare do it.
const CAN_FROST = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
const useLiveBlur = () => useSyncExternalStore(onOrbLevel, orbLevel) === 'rich' && CAN_FROST;

export function GlassBackdrop({ children, moving = false, night = false }: { children: React.ReactNode; moving?: boolean; night?: boolean }) {
    const dark = night || currentLook() === 'dark';
    return (
        <View style={[styles.root, night && styles.rootNight]}>
            {/* The phone's own buttons and clock contrast with what is behind them. */}
            <NavigationBar style={dark ? 'light' : 'dark'} />
            <StatusBar style={dark ? 'light' : 'dark'} />
            <Depth dark={dark} moving={moving} />
            <NightContext.Provider value={night}>{children}</NightContext.Provider>
        </View>
    );
}

// Content that slides behind panes of glass. `over` floats on top, and every
// `frost` Glass in it can show the content passing by, blurred.
export function GlassStage({ children, over }: { children: React.ReactNode; over: React.ReactNode }) {
    const behind = useRef<View | null>(null);
    const [height, setHeight] = useState(0);
    return (
        <View style={styles.stage} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
            <BlurTargetView ref={behind} style={StyleSheet.absoluteFill}>
                <Depth dark={currentLook() === 'dark'} />
                {children}
            </BlurTargetView>
            <BehindContext.Provider value={behind}>
                <StageHeight.Provider value={height}>{over}</StageHeight.Provider>
            </BehindContext.Provider>
        </View>
    );
}

// The page again, between a floating bar and the edge of the screen: what slides
// under the bar melts away and never comes out on the other side. `middle` and
// `end` say how far from the edge the bar has its middle and where it ends: a
// blurred bar lets the content reach its middle, a clear one stops it at its end.
export function EdgeCover({ edge, middle, end }: { edge: 'top' | 'bottom'; middle: number; end: number }) {
    const stage = useContext(StageHeight);
    const live = useLiveBlur();
    if (!stage) return null;
    const solid = Math.round(live ? middle - 10 : end - 8);
    const piece = (from: number, size: number, opacity: number) => (
        <View key={from} style={[styles.edge, { height: size, opacity, [edge]: from }]}>
            <View style={{ marginTop: edge === 'top' ? -from : from + size - stage }}><Depth dark={currentLook() === 'dark'} /></View>
        </View>
    );
    return (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            {piece(0, solid, 1)}
            {FADE.map((opacity, i) => piece(solid + i * FADE_STEP, FADE_STEP, opacity))}
        </View>
    );
}

type GlassProps = {
    children?: React.ReactNode;
    style?: StyleProp<ViewStyle>;
    tint?: string;
    // For panes that float over content that moves, inside a GlassStage: where
    // the phone can afford it, the content shows through, blurred.
    frost?: boolean;
    // Off for the rows after the first in a card made of rows: one light, one card.
    sheen?: boolean;
};

// A pane of glass: see-through, lit from above, with a thin bright edge.
export function Glass({ children, style, tint, frost = false, sheen = true }: GlassProps) {
    const night = useContext(NightContext);
    const behind = useContext(BehindContext);
    const palette = night ? nightColors : colors;
    const dark = night || currentLook() === 'dark';
    const live = useLiveBlur();
    const blurs = frost && live && !!behind;
    return (
        <View style={[styles.shell, night && styles.shellNight, style]}>
            {blurs && (
                <BlurView
                    tint={dark ? 'dark' : 'light'}
                    intensity={FROST}
                    blurTarget={behind}
                    blurMethod="dimezisBlurViewSdk31Plus"
                    style={StyleSheet.absoluteFill}
                />
            )}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: blurs ? palette.frostTint : tint ?? palette.glassTint }]} />
            {sheen && <LinearGradient pointerEvents="none" colors={(night ? nightGradients : gradients).paneSheen} style={StyleSheet.absoluteFill} />}
            {children}
        </View>
    );
}

const FROST = 45;
const FADE_STEP = 4;
const FADE = [0.9, 0.74, 0.56, 0.38, 0.22, 0.09];

const styles = themed(() => StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.ink },
    rootNight: { backgroundColor: nightColors.ink },
    stage: { flex: 1 },
    edge: { position: 'absolute', left: 0, right: 0, overflow: 'hidden' },
    shellNight: { borderColor: nightColors.paneEdge },
    shell: {
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: colors.paneEdge,
    },
}));
