import React, { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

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
    calm0: '#36455F', calm1: '#222D43', calm2: '#151D2E', calmBand: '#A9B8D3', calmGlow: 0.17,
};
// The same satin in daylight: silver paper with white folds.
const LIGHT: typeof DARK = {
    base0: '#F6F9FD', base1: '#E4EBF6', base2: '#CFDAEB', edge0: '#D3DDEC', shine: '#FFFFFF', edge1: '#CBD6E7',
    bands: ['#EEF3FA', '#E7EEF8', '#E1E9F5'], blue: 0.12,
    calm0: '#F1F5FB', calm1: '#E6ECF6', calm2: '#DBE4F1', calmBand: '#FFFFFF', calmGlow: 0.6,
};
type Tone = typeof DARK;

// With `moving`, each band sways slowly on its own, out of step with the others.
const SWAY = [
    { duration: 9000, x: 34, y: 16 },
    { duration: 12000, x: -40, y: 20 },
    { duration: 15000, x: 30, y: -18 },
];

// `calm` keeps the same waves, far softer, behind anything there is to read.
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

function CalmSilk({ tone }: { tone: Tone }) {
    return (
        <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
            <Defs>
                <LinearGradient id="silk-calm-base" x1="0" y1="0" x2="0.4" y2="1">
                    <Stop offset="0" stopColor={tone.calm0} />
                    <Stop offset="0.45" stopColor={tone.calm1} />
                    <Stop offset="1" stopColor={tone.calm2} />
                </LinearGradient>
                {BANDS.map((band, i) => (
                    <LinearGradient key={i} id={`silk-calm-band-${i}`} x1="0" y1="0" x2="0.15" y2="1">
                        <Stop offset="0" stopColor={tone.calmBand} stopOpacity={0} />
                        <Stop offset="0.5" stopColor={tone.calmBand} stopOpacity={tone.calmGlow} />
                        <Stop offset="1" stopColor={tone.calmBand} stopOpacity={0} />
                    </LinearGradient>
                ))}
            </Defs>
            <Rect x="0" y="0" width="400" height="860" fill="url(#silk-calm-base)" />
            {BANDS.map((band, i) => (
                <Path key={i} d={band.d} fill={`url(#silk-calm-band-${i})`} />
            ))}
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
    return (
        <>
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
                <SilkDefs tone={tone} />
                <Rect x="0" y="0" width="400" height="860" fill="url(#silk-base)" />
            </Svg>
            {BANDS.map((band, i) => (
                <SwayingBand key={i} index={i} d={band.d} tone={tone} />
            ))}
            <Svg pointerEvents="none" style={StyleSheet.absoluteFill} viewBox="0 0 400 860" preserveAspectRatio="xMidYMid slice">
                <SilkDefs tone={tone} />
                <Rect x="0" y="0" width="400" height="860" fill="url(#silk-blue)" />
            </Svg>
        </>
    );
}

function SwayingBand({ index, d, tone }: { index: number; d: string; tone: Tone }) {
    const sway = SWAY[index];
    const p = useSharedValue(0);
    useEffect(() => {
        p.value = withRepeat(withTiming(1, { duration: sway.duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    }, [p, sway.duration]);
    const style = useAnimatedStyle(() => ({
        transform: [
            { translateX: (p.value - 0.5) * sway.x },
            { translateY: (p.value - 0.5) * sway.y },
            { scaleY: 1 + 0.06 * p.value },
        ],
    }));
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
