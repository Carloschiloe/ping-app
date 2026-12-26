import React, { useEffect, useId, useMemo } from 'react';
import Animated, {
    SharedValue,
    useAnimatedProps,
    useAnimatedStyle,
    useFrameCallback,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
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

// The drawing changes thirty times a second: smooth to the eye, light on the phone.
const FRAME_MS = 32;

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Drawing = { turn: number; threads: string[]; comets: ReturnType<typeof comets> | null };

function draw(c: number, R: number, turn: number, clock: number, wave: number, large: boolean): Drawing {
    'worklet';
    return {
        turn,
        threads: silkThreads(c, R, turn, clock, wave, large ? 26 : 9, large ? 24 : 12),
        comets: large ? comets(c, R, turn) : null,
    };
}

// Vorian's presence: a sphere of silk made of light, with six comets around it.
// Its threads ripple while there is a voice, the person's or Vorian's, and
// everything moves faster while it thinks.
export function PingOrb({ size = 34, state = 'idle', paused = false }: { size?: number; state?: PingOrbState; paused?: boolean }) {
    const id = useId().replace(/[^a-zA-Z0-9]/g, '');
    const c = size / 2;
    const R = size * 0.36;
    // A small sphere has fewer, thicker threads and no comets, or it turns into a smudge.
    const large = size >= 80;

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
        if (since.value < FRAME_MS) return;
        since.value = 0;
        drawing.value = draw(c, R, turn.value, clock.value, wave.value, large);
    }, !paused);
    // A screen kept underneath another one stops animating its sphere.
    useEffect(() => {
        frames.setActive(!paused);
    }, [frames, paused]);

    const breath = useAnimatedStyle(() => ({ transform: [{ scale: 1 + (0.008 + wave.value * 0.4) * Math.sin(clock.value * 1.6) }] }));
    const reach = R * 0.93;
    const url = (name: string) => `url(#${id}${name})`;

    return (
        <Animated.View style={[{ width: size, height: size }, breath]}>
            <Svg width={size} height={size}>
                <Defs>
                    <RadialGradient id={`${id}glow`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0.62" stopColor={GLOW} stopOpacity={large ? 0.44 : 0.3} />
                        <Stop offset="1" stopColor={GLOW} stopOpacity={0} />
                    </RadialGradient>
                    <RadialGradient id={`${id}body`} cx="35%" cy="30%" r="80%">
                        {(large ? BODY : BODY_SMALL).map((color, i) => <Stop key={color} offset={i / 2} stopColor={color} />)}
                    </RadialGradient>
                    {INSIDE.map((light, i) => (
                        <RadialGradient key={light.color} id={`${id}in${i}`} cx="50%" cy="50%" r="50%">
                            <Stop offset="0" stopColor={light.color} stopOpacity={light.opacity * (large ? 1 : 0.85)} />
                            <Stop offset="1" stopColor={light.color} stopOpacity={0} />
                        </RadialGradient>
                    ))}
                    {/* The threads fade before they meet at the sides. */}
                    <LinearGradient id={`${id}silk`} gradientUnits="userSpaceOnUse" x1={c - reach * 0.93} y1={c + reach * 0.37} x2={c + reach * 0.93} y2={c - reach * 0.37}>
                        <Stop offset="0" stopColor={WHITE} stopOpacity={0} />
                        <Stop offset="0.3" stopColor={WHITE} stopOpacity={1} />
                        <Stop offset="0.7" stopColor={WHITE} stopOpacity={1} />
                        <Stop offset="1" stopColor={WHITE} stopOpacity={0} />
                    </LinearGradient>
                    <RadialGradient id={`${id}rim`} cx="50%" cy="50%" r="50%">
                        <Stop offset="0.8" stopColor={WHITE} stopOpacity={0} />
                        <Stop offset="0.95" stopColor={WHITE} stopOpacity={large ? 0.25 : 0.1} />
                        <Stop offset="1" stopColor={WHITE} stopOpacity={large ? 0.7 : 0.35} />
                    </RadialGradient>
                    <ClipPath id={`${id}clip`}>
                        <Circle cx={c} cy={c} r={R} />
                    </ClipPath>
                </Defs>
                <Circle cx={c} cy={c} r={c} fill={url('glow')} />
                {large && <Comets side="back" drawing={drawing} first={first} size={size} />}
                <Circle cx={c} cy={c} r={R} fill={url('body')} />
                <G clipPath={url('clip')}>
                    {INSIDE.map((light, i) => <Light key={light.color} index={i} c={c} R={R} fill={url(`in${i}`)} drawing={drawing} />)}
                    {first.threads.map((_, i) => <Threads key={i} index={i} stroke={url('silk')} width={large ? size * 0.0036 : size * 0.013} drawing={drawing} first={first} />)}
                </G>
                <Circle cx={c} cy={c} r={R} fill={url('rim')} />
                {large && <Comets side="front" drawing={drawing} first={first} size={size} />}
            </Svg>
        </Animated.View>
    );
}

type Moving = { drawing: SharedValue<Drawing> };

function Light({ index, c, R, fill, drawing }: Moving & { index: number; c: number; R: number; fill: string }) {
    const start = lightAt(index, c, R, 0);
    const props = useAnimatedProps(() => lightAt(index, c, R, drawing.value.turn));
    return <AnimatedCircle cx={start.cx} cy={start.cy} r={R * LIGHTS[index].size} fill={fill} animatedProps={props} />;
}

function Threads({ index, stroke, width, drawing, first }: Moving & { index: number; stroke: string; width: number; first: Drawing }) {
    const props = useAnimatedProps(() => ({
        d: drawing.value.threads[index],
        strokeOpacity: 0.3 + 0.35 * Math.abs(Math.sin(index * 1.05 + drawing.value.turn * 2)),
    }));
    return <AnimatedPath d={first.threads[index]} strokeOpacity={0.5} animatedProps={props} stroke={stroke} strokeWidth={width} fill="none" />;
}

function Comets({ side, drawing, first, size }: Moving & { side: 'front' | 'back'; first: Drawing; size: number }) {
    const dim = side === 'front' ? 1 : 0.45;
    const tail = useAnimatedProps(() => ({ d: drawing.value.comets?.[side].tail ?? 'M0 0' }));
    const near = useAnimatedProps(() => ({ d: drawing.value.comets?.[side].near ?? 'M0 0' }));
    const halo = useAnimatedProps(() => ({ d: drawing.value.comets?.[side].heads ?? 'M0 0' }));
    const head = useAnimatedProps(() => ({ d: drawing.value.comets?.[side].heads ?? 'M0 0' }));
    const start = first.comets?.[side];
    const line = { stroke: WHITE, fill: 'none', strokeLinecap: 'round' as const };
    return (
        <>
            <AnimatedPath {...line} d={start?.tail} animatedProps={tail} strokeOpacity={0.22 * dim} strokeWidth={size * 0.004} />
            <AnimatedPath {...line} d={start?.near} animatedProps={near} strokeOpacity={0.5 * dim} strokeWidth={size * 0.005} />
            <AnimatedPath {...line} d={start?.heads} animatedProps={halo} strokeOpacity={0.28 * dim} strokeWidth={size * 0.03} />
            <AnimatedPath {...line} d={start?.heads} animatedProps={head} strokeOpacity={dim} strokeWidth={size * 0.014} />
        </>
    );
}
