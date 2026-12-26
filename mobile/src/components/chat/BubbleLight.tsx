import React, { createContext, useContext } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import Animated, { measure, useAnimatedReaction, useAnimatedRef, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { gradients } from '../../design/tokens';
import { lightShift } from '../../utils/bubbleSky';

// How far the chat has scrolled, and how many times it changed place for any
// other reason: a new message, the keyboard, the end of a scroll.
type BubbleSky = { scroll: SharedValue<number>; moves: SharedValue<number> };
const ChatScrollContext = createContext<BubbleSky | null>(null);
export const ChatScrollProvider = ChatScrollContext.Provider;

const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

// The color of my bubbles belongs to the screen, not to each one: they are
// windows onto a single light, so they change color as the chat moves.
//
// Each bubble finds its place once and then only adds the scroll to it: asking
// the phone where every bubble is, on every frame, is what made scrolling heavy.
export function BubbleLight() {
    const sky = useContext(ChatScrollContext);
    const window = useAnimatedRef<Animated.View>();
    const laid = useSharedValue(0);
    const origin = useSharedValue<number | null>(null);
    const height = Dimensions.get('screen').height;
    useAnimatedReaction(() => laid.value + (sky ? sky.moves.value : 0), () => {
        const place = laid.value > 0 ? measure(window) : null;
        if (place) origin.value = place.pageY - (sky ? sky.scroll.value : 0);
    });
    const still = useAnimatedStyle(() => ({
        transform: [{ translateY: lightShift(origin.value, sky ? sky.scroll.value : 0, height) }],
    }));
    return (
        <Animated.View ref={window} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={() => { laid.value += 1; }}>
            <AnimatedGradient colors={gradients.bubbleMe} style={[styles.light, { height }, still]} />
        </Animated.View>
    );
}

const styles = StyleSheet.create({ light: { position: 'absolute', top: 0, left: 0, right: 0 } });
