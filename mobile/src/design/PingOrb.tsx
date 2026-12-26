import React, { memo, useEffect, useId, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    SharedValue,
    useAnimatedProps,
    useAnimatedStyle,
    useFrameCallback,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { comets, LIGHTS, lightAt, silkThreads } from './sphere';

export type PingOrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

// How fast the light moves in each state.
const SPEED: Record<PingOrbState, number> = { idle: 0.3, listening: 0.55, thinking: 1.8, speaking: 0.8 };

// How much the threads sway: calm at rest, alive with a voice.
const WAVE: Record<PingOrbState, number> = { idle: 0.004, listening: 0.03, thinking: 0.01, speaking: 0.055 };

// Silver-white turning into Vorian's blue.
const BODY = ['#C9DFFC', '#7FADF3', '#2F62C8'];
// The small one is deeper, so it still stands out on a light screen.
const BODY_SMALL = ['#C4DBFD', '#669CF6', '#2459CC'];
// The lights inside, in the order of LIGHTS.
const INSIDE = [
    { color: '#3F7CF0', opacity: 0.75 },
    { color: '#6FD0FF', opacity: 0.6 },
    { color: '#FFFFFF', opacity: 0.95 },
    { color: '#8FA8FF', opacity: 0.45 },
];
const GLOW = '#4C86F5';
const WHITE = '#FFFFFF';

// How often the drawing changes. Every change costs the phone real work, and a
// busy phone loses taps: the big sphere, calm at rest, needs few, and the small
// one, always on screen in the lists, hardly any.
const FRAME_MS = { large: 48, calm: 80, small: 200 };

const AnimatedPath = Animated.createAnimatedComponent(Path);

type Drawing = { turn: number; clock: number; wave: number; threads: string; tail: string; heads: string; backTail: string; backHeads: string };

function draw(c: number, R: number, turn: number, clock: number, wave: number, large: boolean): Drawing {
    'worklet';
    const threads = silkThreads(c, R, turn, clock, wave, large ? 22 : 9, large ? 16 : 10).join('');
    if (!large) return { turn, clock, wave, threads, tail: '', heads: '', backTail: '', backHeads: '' };
    const { front, back } = comets(c, R, turn);
    return { turn, clock, wave, threads, tail: front.tail, heads: front.heads, backTail: back.tail, backHeads: back.heads };
}

// Vorian's presence: a sphere of silk made of light, with six comets around it.
// Its threads ripple while there is a voice, the person's or Vorian's, and
// everything moves faster while it thinks.
//
// What never changes (the glow, the body, the rim) is drawn once; the lights
// inside only slide; the threads and the comets are the only thing redrawn.
export function PingOrb({ size = 34, state = 'idle', paused = false }: { size?: number; state?: PingOrbState; paused?: boolean }) {
    const c = size / 2;
    const R = size * 0.36;
    // A small sphere has fewer, thicker threads and no comets, or it turns into a smudge.
    const large = size >= 80;
    const every = !large && state === 'idle' ? FRAME_MS.small : state === 'idle' ? FRAME_MS.calm : FRAME_MS.large;

    const first = useMemo(() => draw(c, R, 0, 0, 0, large), [c, R, large]);
    const drawing = useSharedValue<Drawing>(first);
    const turn = useSharedValue(0);
    const clock = useSharedValue(0);
    const since = useSharedValue(0);
    const speed = useSharedValue(SPEED[state]);
    const wave = useSharedValue(WAVE[state]);

    useEffect(() => {
        speed.value = withTiming(SPEED[state], { duration: 500 });
        wave.value = withTiming(WAVE[state], { duration: 500 });
    }, [speed, state, wave]);

    const frames = useFrameCallback((frame) => {
        // Coming back from another app must not make the light jump.
        const ms = Math.min(50, frame.timeSincePreviousFrame ?? 16);
        turn.value += (ms / 1000) * speed.value;
        clock.value += ms / 1000;
        since.value += ms;
        if (since.value < every) return;
        since.value = 0;
        drawing.value = draw(c, R, turn.value, clock.value, wave.value, large);
    }, !paused);
    // A screen kept underneath another one stops animating its sphere.
    useEffect(() => {
        frames.setActive(!paused);
    }, [frames, paused]);

    const breath = useAnimatedStyle(() => {
        const { wave: sway, clock: at } = drawing.value;
        return { transform: [{ scale: large ? 1 + (0.008 + sway * 0.4) * Math.sin(at * 1.6) : 1 }] };
    });
    const inside = { position: 'absolute' as const, left: c - R, top: c - R, width: R * 2, height: R * 2, borderRadius: R, overflow: 'hidden' as const };

    return (
        <Animated.View style={[{ width: size, height: size }, breath]}>
            <Glow size={size} large={large} />
            {large && <Comets side="back" drawing={drawing} first={first} size={size} />}
            <Body size={size} large={large} />
            <View style={inside}>
                {INSIDE.map((light, i) => <Light key={light.color} index={i} R={R} large={large} drawing={drawing} />)}
            </View>
            <Threads size={size} large={large} drawing={drawing} first={first} />
            <Rim size={size} large={large} />
            {large && <Comets side="front" drawing={drawing} first={first} size={size} />}
        </Animated.View>
    );
}

const useName = () => useId().replace(/[^a-zA-Z0-9]/g, '');

const Glow = memo(function Glow({ size, large }: { size: number; large: boolean }) {
    const id = useName();
    return (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
                <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                    <Stop offset="0.62" stopColor={GLOW} stopOpacity={large ? 0.44 : 0.3} />
                    <Stop offset="1" stopColor={GLOW} stopOpacity={0} />
                </RadialGradient>
            </Defs>
            <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#${id})`} />
        </Svg>
    );
});

// The body and the rim are drawn on the whole square, never on one that fits
// them exactly, or the phone trims their edges.
const Body = memo(function Body({ size, large }: { size: number; large: boolean }) {
    const id = useName();
    return (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
                <RadialGradient id={id} cx="35%" cy="30%" r="80%">
                    {(large ? BODY : BODY_SMALL).map((color, i) => <Stop key={color} offset={i / 2} stopColor={color} />)}
                </RadialGradient>
            </Defs>
            <Circle cx={size / 2} cy={size / 2} r={size * 0.36} fill={`url(#${id})`} />
        </Svg>
    );
});

const Rim = memo(function Rim({ size, large }: { size: number; large: boolean }) {
    const id = useName();
    return (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
                <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                    <Stop offset="0.8" stopColor={WHITE} stopOpacity={0} />
                    <Stop offset="0.95" stopColor={WHITE} stopOpacity={large ? 0.25 : 0.1} />
                    <Stop offset="1" stopColor={WHITE} stopOpacity={large ? 0.7 : 0.35} />
                </RadialGradient>
            </Defs>
            <Circle cx={size / 2} cy={size / 2} r={size * 0.36} fill={`url(#${id})`} />
        </Svg>
    );
});

type Moving = { drawing: SharedValue<Drawing> };

// A soft light painted once that slides around inside the sphere.
function Light({ index, R, large, drawing }: Moving & { index: number; R: number; large: boolean }) {
    const id = useName();
    const r = R * LIGHTS[index].size;
    const light = INSIDE[index];
    const slide = useAnimatedStyle(() => {
        const at = lightAt(index, R, R, drawing.value.turn);
        return { transform: [{ translateX: at.cx - r }, { translateY: at.cy - r }] };
    });
    return (
        <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: r * 2, height: r * 2 }, slide]}>
            <Svg width={r * 2} height={r * 2}>
                <Defs>
                    <RadialGradient id={id} cx="50%" cy="50%" r="50%">
                        <Stop offset="0" stopColor={light.color} stopOpacity={light.opacity * (large ? 1 : 0.85)} />
                        <Stop offset="1" stopColor={light.color} stopOpacity={0} />
                    </RadialGradient>
                </Defs>
                <Circle cx={r} cy={r} r={r} fill={`url(#${id})`} />
            </Svg>
        </Animated.View>
    );
}

function Threads({ size, large, drawing, first }: Moving & { size: number; large: boolean; first: Drawing }) {
    const id = useName();
    const c = size / 2;
    const reach = size * 0.36 * 0.93;
    const props = useAnimatedProps(() => ({ d: drawing.value.threads }));
    return (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <Defs>
                {/* The threads fade before they meet at the sides. */}
                <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={c - reach * 0.93} y1={c + reach * 0.37} x2={c + reach * 0.93} y2={c - reach * 0.37}>
                    <Stop offset="0" stopColor={WHITE} stopOpacity={0} />
                    <Stop offset="0.3" stopColor={WHITE} stopOpacity={1} />
                    <Stop offset="0.7" stopColor={WHITE} stopOpacity={1} />
                    <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
                </LinearGradient>
            </Defs>
            <AnimatedPath d={first.threads} animatedProps={props} stroke={`url(#${id})`} strokeOpacity={0.5} strokeWidth={large ? size * 0.0036 : size * 0.013} fill="none" />
        </Svg>
    );
}

function Comets({ side, drawing, first, size }: Moving & { side: 'front' | 'back'; first: Drawing; size: number }) {
    const front = side === 'front';
    const dim = front ? 1 : 0.45;
    const tail = useAnimatedProps(() => ({ d: front ? drawing.value.tail : drawing.value.backTail }));
    const heads = useAnimatedProps(() => ({ d: front ? drawing.value.heads : drawing.value.backHeads }));
    const line = { stroke: WHITE, fill: 'none', strokeLinecap: 'round' as const };
    return (
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
            <AnimatedPath {...line} d={front ? first.tail : first.backTail} animatedProps={tail} strokeOpacity={0.35 * dim} strokeWidth={size * 0.0045} />
            <AnimatedPath {...line} d={front ? first.heads : first.backHeads} animatedProps={heads} strokeOpacity={dim} strokeWidth={size * 0.016} />
        </Svg>
    );
}
