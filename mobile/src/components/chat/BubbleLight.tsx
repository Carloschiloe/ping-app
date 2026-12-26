import React, { createContext, useContext } from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import Animated, { measure, useAnimatedRef, useAnimatedStyle, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { gradients } from '../../design/tokens';

// How far the chat has moved: every change makes the bubbles look again at
// where on the screen they are.
const ChatScrollContext = createContext<SharedValue<number> | null>(null);
export const ChatScrollProvider = ChatScrollContext.Provider;

const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

// The color of my bubbles belongs to the screen, not to each one: they are
// windows onto a single light, so they change color as the chat moves.
export function BubbleLight() {
    const scroll = useContext(ChatScrollContext);
    const window = useAnimatedRef<Animated.View>();
    const laid = useSharedValue(0);
    const height = Dimensions.get('screen').height;
    const still = useAnimatedStyle(() => {
        // Reading it is what makes this run again on every move.
        const moved = scroll ? scroll.value : 0;
        const place = laid.value > 0 && Number.isFinite(moved) ? measure(window) : null;
        return { transform: [{ translateY: place ? -place.pageY : -height / 2 }] };
    });
    return (
        <Animated.View ref={window} pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={() => { laid.value += 1; }}>
            <AnimatedGradient colors={gradients.bubbleMe} style={[styles.light, { height }, still]} />
        </Animated.View>
    );
}

const styles = StyleSheet.create({ light: { position: 'absolute', top: 0, left: 0, right: 0 } });
