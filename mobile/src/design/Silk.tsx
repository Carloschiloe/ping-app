import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

// Brushed-silver waves: broad satin bands that catch the light in the middle
// and fall into shadow at their edges. Drawn once, scaled to fill the screen.
const BANDS = [
    { d: 'M-80,70 C60,-10 230,210 480,90 L480,300 C250,410 80,190 -80,290 Z' },
    { d: 'M-80,330 C110,240 270,480 480,360 L480,520 C270,640 110,420 -80,540 Z' },
    { d: 'M-80,600 C130,510 290,730 480,620 L480,780 C290,900 130,690 -80,800 Z' },
];

const DARK = {
    base0: '#2A2D34', base1: '#14161A', base2: '#08090B', edge0: '#101115', shine: '#A3ABB8', edge1: '#0C0D10',
    bands: ['#6A7282', '#5A6272', '#4E5665'], blue: 0.22,
    calm0: '#17223A', calm1: '#0D1424', glowBlue: '#3B7BFA', glowBlueOn: 0.30, glowSilver: '#9FB6E0', glowSilverOn: 0.12,
};
// The same satin in daylight: silver paper with white folds.
const LIGHT: typeof DARK = {
    base0: '#F6F9FD', base1: '#E4EBF6', base2: '#CFDAEB', edge0: '#D3DDEC', shine: '#FFFFFF', edge1: '#CBD6E7',
    bands: ['#EEF3FA', '#E7EEF8', '#E1E9F5'], blue: 0.12,
    calm0: '#F7F9FD', calm1: '#EEF2F9', glowBlue: '#6FA2FF', glowBlueOn: 0.22, glowSilver: '#B9C9E8', glowSilverOn: 0.28,
};
type Tone = typeof DARK;

// With `moving`, each band sways slowly on its own, out of step with the others.
const SWAY = [
    { duration: 9000, x: 34, y: 16 },
    { duration: 12000, x: -40, y: 20 },
    { duration: 15000, x: 30, y: -18 },
];
// The waves travel a few points per second, so ten small steps a second look the
// same as sixty, and each step makes the phone blur again every glass on top.
const STEP_MS = 100;

// `calm` is behind anything there is to read: a clean page with two soft lights, no waves.
export function Silk({ moving = false, calm = false, dark = true }: { moving?: boolean; calm?: boolean; dark?: boolean }) {
    const tone = dark ? DARK : LIGHT;
    if (calm) return <CalmSilk tone={tone} />;
    if (moving) return <MovingSilk tone={tone} />;
    return (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
            <SilkDefs tone={tone} />
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-base)" />
            {BANDS.map((band, i) => (
                <Path key={i} d={band.d} fill={`url(#silk-band-${i})`} opacity={0.7 - i * 0.1} />
            ))}
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-blue)" />
        </Svg>
    );
}

// Behind a conversation: soft fields of blue, cyan and lilac light, so the glass
// of the bubbles has something to let through. Drawn once, it never moves.
const AURORA = {
    dark: { top: '#132040', bottom: '#0B1122', lights: [['#3B7BFA', 0.42], ['#1FA4D6', 0.26], ['#4F63EA', 0.34], ['#2C5FD8', 0.30]] },
    light: { top: '#E0EAFC', bottom: '#D9E4F9', lights: [['#5B9BFF', 0.46], ['#6FD6FF', 0.42], ['#8FA6FF', 0.42], ['#FFFFFF', 0.90]] },
} as const;
const AURORA_AT = [[410, 400, 250], [-10, 480, 250], [390, 760, 300], [90, 640, 210]] as const;

export function ChatAurora({ dark }: { dark: boolean }) {
    const { top, bottom, lights } = dark ? AURORA.dark : AURORA.light;
    return (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="none">
            <Defs>
                <LinearGradient id="aurora-base" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={top} />
                    <Stop offset="1" stopColor={bottom} />
                </LinearGradient>
                {lights.map(([color, on], i) => (
                    <RadialGradient key={i} id={`aurora-${i}`} gradientUnits="userSpaceOnUse" cx={AURORA_AT[i][0]} cy={AURORA_AT[i][1]} r={AURORA_AT[i][2]}>
                        <Stop offset="0" stopColor={color} stopOpacity={on} />
                        <Stop offset="0.5" stopColor={color} stopOpacity={on * 0.4} />
                        <Stop offset="1" stopColor={color} stopOpacity={0} />
                    </RadialGradient>
                ))}
            </Defs>
            <Rect x="0" y="0" width="400" height="860" fill="url(#aurora-base)" />
            {lights.map((_, i) => <Rect key={i} x="0" y="0" width="400" height="860" fill={`url(#aurora-${i})`} />)}
        </Svg>
    );
}

function CalmSilk({ tone }: { tone: Tone }) {
    return (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
            <Defs>
                <LinearGradient id="silk-calm-base" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={tone.calm0} />
                    <Stop offset="1" stopColor={tone.calm1} />
                </LinearGradient>
                <RadialGradient id="silk-calm-blue" gradientUnits="userSpaceOnUse" cx="380" cy="-20" r="380">
                    <Stop offset="0" stopColor={tone.glowBlue} stopOpacity={tone.glowBlueOn} />
                    <Stop offset="1" stopColor={tone.glowBlue} stopOpacity={0} />
                </RadialGradient>
                <RadialGradient id="silk-calm-silver" gradientUnits="userSpaceOnUse" cx="0" cy="620" r="420">
                    <Stop offset="0" stopColor={tone.glowSilver} stopOpacity={tone.glowSilverOn} />
                    <Stop offset="1" stopColor={tone.glowSilver} stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-calm-base)" />
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-calm-blue)" />
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-calm-silver)" />
        </Svg>
    );
}

function SilkDefs({ tone }: { tone: Tone }) {
    return (
        <Defs>
            <LinearGradient id="silk-base" x1="0" y1="0" x2="0.6" y2="1">
                <Stop offset="0" stopColor={tone.base0} />
                <Stop offset="0.5" stopColor={tone.base1} />
                <Stop offset="1" stopColor={tone.base2} />
            </LinearGradient>
            {BANDS.map((band, i) => (
                <LinearGradient key={i} id={`silk-band-${i}`} x1="0" y1="0" x2="0.15" y2="1">
                    <Stop offset="0" stopColor={tone.edge0} />
                    <Stop offset="0.42" stopColor={tone.bands[i]} />
                    <Stop offset="0.5" stopColor={tone.shine} />
                    <Stop offset="0.6" stopColor={tone.bands[i]} />
                    <Stop offset="1" stopColor={tone.edge1} />
                </LinearGradient>
            ))}
            <LinearGradient id="silk-blue" x1="0" y1="0" x2="1" y2="1">
                <Stop offset="0" stopColor="#3B82F6" stopOpacity={0} />
                <Stop offset="0.5" stopColor="#3B82F6" stopOpacity={tone.blue} />
                <Stop offset="1" stopColor="#3B82F6" stopOpacity={0} />
            </LinearGradient>
        </Defs>
    );
}

function MovingSilk({ tone }: { tone: Tone }) {
    // One clock for the three bands: they move in the same step, not in three.
    const clock = useSharedValue(0);
    const since = useSharedValue(0);
    useFrameCallback((frame) => {
        since.value += Math.min(STEP_MS, frame.timeSincePreviousFrame ?? 16);
        if (since.value < STEP_MS) return;
        clock.value += since.value;
        since.value = 0;
    }, !useReducedMotion());
    return (
        <>
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
                <SilkDefs tone={tone} />
                <Rect x="0" y="0" width="400" height="860" fill="url(#silk-base)" />
            </Svg>
            {BANDS.map((band, i) => (
                <SwayingBand key={i} index={i} d={band.d} tone={tone} clock={clock} />
            ))}
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
                <SilkDefs tone={tone} />
                <Rect x="0" y="0" width="400" height="860" fill="url(#silk-blue)" />
            </Svg>
        </>
    );
}

function SwayingBand({ index, d, tone, clock }: { index: number; d: string; tone: Tone; clock: SharedValue<number> }) {
    const sway = SWAY[index];
    const style = useAnimatedStyle(() => {
        const p = 0.5 - 0.5 * Math.cos((Math.PI * clock.value) / sway.duration);
        return {
            transform: [
                { translateX: (p - 0.5) * sway.x },
                { translateY: (p - 0.5) * sway.y },
                { scaleY: 1 + 0.06 * p },
            ],
        };
    });
    return (
        <Animated.View pointerEvents="none" style={[styles.band, style]}>
            <Svg style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
                <SilkDefs tone={tone} />
                <Path d={d} fill={`url(#silk-band-${index})`} opacity={0.7 - index * 0.1} />
            </Svg>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    // A little larger than the screen, so a band never shows its edge as it sways.
    band: { position: 'absolute', top: -30, bottom: -30, left: -40, right: -40 },
});
