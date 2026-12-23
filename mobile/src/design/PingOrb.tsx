import React, { useEffect, useId } from 'react';
import { View } from 'react-native';
import Animated, {
    SharedValue,
    useAnimatedStyle,
    useFrameCallback,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

export type PingOrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

// How fast the light travels around the pearl in each state (radians per second).
const SPEED: Record<PingOrbState, number> = { idle: 0.4, listening: 0.7, thinking: 2.8, speaking: 1 };

// How much the pearl swells: a slow breath at rest, a livelier one with a voice.
const SWELL: Record<PingOrbState, number> = { idle: 0.012, listening: 0.025, thinking: 0.012, speaking: 0.045 };

// From lit silver-white to Vorian's blue.
const PEARL = [
    { at: 0, color: '#FFFFFF' },
    { at: 0.3, color: '#DCE8FD' },
    { at: 0.62, color: '#7FAEFB' },
    { at: 1, color: '#2C66EE' },
];
const GLOW = '#2D64E1';
const RING = '#5B95FA';

// Vorian's presence: a matte pearl whose light slowly travels around it. Fine
// rings leave it only while there is a voice, the person's or Vorian's.
export function PingOrb({ size = 34, state = 'idle', paused = false }: { size?: number; state?: PingOrbState; paused?: boolean }) {
    const id = useId().replace(/[^a-zA-Z0-9]/g, '');
    const turn = useSharedValue(0);
    const clock = useSharedValue(0);
    const speed = useSharedValue(SPEED[state]);
    const swell = useSharedValue(SWELL[state]);
    const voice = useSharedValue(0);
    const talking = state === 'listening' || state === 'speaking';

    useEffect(() => {
        speed.value = withTiming(SPEED[state], { duration: 500 });
        swell.value = withTiming(SWELL[state], { duration: 500 });
        voice.value = withTiming(talking ? 1 : 0, { duration: 500 });
    }, [speed, state, swell, talking, voice]);

    const frames = useFrameCallback((frame) => {
        const dt = (frame.timeSincePreviousFrame ?? 16) / 1000;
        turn.value += dt * speed.value;
        clock.value += dt;
    }, !paused);
    // A screen kept underneath another one stops animating its pearl.
    useEffect(() => {
        frames.setActive(!paused);
    }, [frames, paused]);

    const c = size / 2;
    const R = size * 0.36;
    // Every layer is drawn on the full square: Android trims a drawing that
    // reaches its own edge, and the pearl would turn with two flat sides.
    const layer = { position: 'absolute' as const, width: size, height: size };

    const body = useAnimatedStyle(() => ({
        transform: [{ scale: 1 + swell.value * Math.sin(clock.value * (1.4 + voice.value * 4)) }],
    }));
    const light = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}rad` }] }));

    return (
        <View style={{ width: size, height: size }}>
            <Svg width={size} height={size} style={{ position: 'absolute' }}>
                <Defs>
                    <RadialGradient id={`${id}glow`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor={GLOW} stopOpacity={0.42} />
                        <Stop offset="0.72" stopColor={GLOW} stopOpacity={0.24} />
                        <Stop offset="1" stopColor={GLOW} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                <Circle cx={c} cy={c + R * 0.14} r={R * 1.22} fill={`url(#${id}glow)`} />
            </Svg>
            {[0, 0.5].map((offset) => (
                <Ring key={offset} offset={offset} clock={clock} voice={voice} size={size} R={R} />
            ))}
            <Animated.View style={[layer, body]}>
                <Animated.View style={[layer, light]}>
                    <Svg width={size} height={size}>
                        <Defs>
                            <LinearGradient id={`${id}pearl`} x1="0.19" y1="0.11" x2="0.81" y2="0.89">
                                {PEARL.map((stop) => (
                                    <Stop key={stop.at} offset={stop.at} stopColor={stop.color} />
                                ))}
                            </LinearGradient>
                            <RadialGradient id={`${id}soft`} cx="50%" cy="50%" r="50%">
                                <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.7} />
                                <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                            </RadialGradient>
                        </Defs>
                        <Circle cx={c} cy={c} r={R} fill={`url(#${id}pearl)`} />
                        {/* Stays inside the pearl: its far edge touches the pearl's. */}
                        <Circle cx={c - R * 0.14} cy={c - R * 0.26} r={R * 0.7} fill={`url(#${id}soft)`} />
                        {/* A hair of blue, so its white side still ends somewhere on a light screen. */}
                        <Circle cx={c} cy={c} r={R - 0.5} fill="none" stroke={GLOW} strokeOpacity={0.26} strokeWidth={1} />
                    </Svg>
                </Animated.View>
            </Animated.View>
        </View>
    );
}

function Ring({ offset, clock, voice, size, R }: { offset: number; clock: SharedValue<number>; voice: SharedValue<number>; size: number; R: number }) {
    const style = useAnimatedStyle(() => {
        const p = (clock.value * 0.55 + offset) % 1;
        return { opacity: voice.value * 0.8 * (1 - p), transform: [{ scale: 1 + p * 0.34 }] };
    });
    return (
        <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size }, style]}>
            <Svg width={size} height={size}>
                <Circle cx={size / 2} cy={size / 2} r={R} fill="none" stroke={RING} strokeWidth={Math.max(1, size * 0.011)} />
            </Svg>
        </Animated.View>
    );
}
