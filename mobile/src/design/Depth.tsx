import React from 'react';
import { Dimensions, Image, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue } from 'react-native-reanimated';

// Large, soft pools of light: deep blue with a touch of champagne at night, sky
// and silver by day. It is what gives every pane of glass on top its depth.
const NIGHT = require('../../assets/images/depth-dark.webp');
const DAY = require('../../assets/images/depth-light.webp');

// The light travels a few points per second, so ten small steps a second look
// the same as sixty, and each one costs the phone a redraw of the glass on top.
const STEP_MS = 100;
const DRIFT = { duration: 14000, x: 34, y: 46 };

// Always as big as the screen, wherever it is drawn from the top left corner:
// a strip cut out of it matches the page exactly, and the keyboard never squeezes it.
const whole = () => { const { width, height } = Dimensions.get('screen'); return { width, height }; };

export function Depth({ dark, moving = false }: { dark: boolean; moving?: boolean }) {
    if (moving) return <Drifting dark={dark} />;
    return <Image source={dark ? NIGHT : DAY} resizeMode="stretch" fadeDuration={0} style={[styles.page, whole()]} />;
}

function Drifting({ dark }: { dark: boolean }) {
    const clock = useSharedValue(0);
    const since = useSharedValue(0);
    useFrameCallback((frame) => {
        since.value += Math.min(STEP_MS, frame.timeSincePreviousFrame ?? 16);
        if (since.value < STEP_MS) return;
        clock.value += since.value;
        since.value = 0;
    }, !useReducedMotion());
    const sway = useAnimatedStyle(() => {
        const p = Math.sin((Math.PI * clock.value) / DRIFT.duration);
        const q = Math.cos((Math.PI * clock.value) / (DRIFT.duration * 1.4));
        return { transform: [{ translateX: p * DRIFT.x }, { translateY: q * DRIFT.y }, { scale: 1.24 }] };
    });
    return (
        <Animated.View pointerEvents="none" style={[styles.page, whole(), sway]}>
            <Image source={dark ? NIGHT : DAY} resizeMode="stretch" fadeDuration={0} style={whole()} />
        </Animated.View>
    );
}

// A piece of the page itself, for a strip at the very top of the screen: what
// scrolls goes under it and is gone.
export function DepthCover({ dark }: { dark: boolean }) {
    return <View pointerEvents="none" style={styles.cover}><Depth dark={dark} /></View>;
}

const styles = StyleSheet.create({
    page: { position: 'absolute', top: 0, left: 0 },
    cover: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, overflow: 'hidden' },
});
