import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { EdgeCover, Glass } from './Glass';
import { colors, gradients, radius, themed } from './tokens';
import { fonts } from './typography';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
    Chats: ['chatbubbles', 'chatbubbles-outline'],
    Hoy: ['checkmark-circle', 'checkmark-circle-outline'],
    Perfil: ['person-circle', 'person-circle-outline'],
};

// Space a screen leaves at its bottom so its last item clears the bar.
export const TAB_BAR_CLEARANCE = 104;

// Air between the edge of the bar and the drop inside it.
const PAD = 5;

// The bar floats: it leaves air above the phone's own buttons too.
const barBottom = (inset: number) => Math.max(inset + 8, 12);

function TabButton({ name, label, focused, onPress }: { name: string; label: string; focused: boolean; onPress: () => void }) {
    const [active, idle] = ICONS[name] ?? ['ellipse', 'ellipse-outline'];
    return (
        <Pressable
            onPress={onPress}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
        >
            <Ionicons name={focused ? active : idle} size={23} color={focused ? colors.onAccent : colors.textSoft} />
            <Text style={[styles.label, focused && styles.labelActive]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
        </Pressable>
    );
}

// The light behind the chosen tab. Its two edges travel on their own springs,
// the one in front faster, so it stretches like a drop on its way. It leaves with
// the touch itself: the screen it leads to may still be getting ready.
const FRONT = { mass: 1, damping: 24, stiffness: 300 };
const BACK = { mass: 1, damping: 24, stiffness: 150 };

function useDrop(index: number) {
    const still = useReducedMotion();
    const left = useSharedValue(index);
    const right = useSharedValue(index + 1);
    const goal = React.useRef(index);
    const [chosen, setChosen] = React.useState(index);
    const slideTo = React.useCallback((to: number) => {
        if (to === goal.current) return;
        const forward = to > goal.current;
        goal.current = to;
        setChosen(to);
        left.value = still ? to : withSpring(to, forward ? BACK : FRONT);
        right.value = still ? to + 1 : withSpring(to + 1, forward ? FRONT : BACK);
    }, [left, right, still]);
    // Going back or following a link also changes the tab.
    React.useEffect(() => slideTo(index), [index, slideTo]);
    return { drop: { left, right }, chosen, slideTo };
}

function Drop({ left, right, step }: { left: SharedValue<number>; right: SharedValue<number>; step: number }) {
    const place = useAnimatedStyle(() => ({
        transform: [
            { translateX: ((left.value + right.value - 1) / 2) * step },
            { scaleX: right.value - left.value },
        ],
    }));
    return (
        <Animated.View pointerEvents="none" style={[styles.drop, { width: step }, place]}>
            <LinearGradient colors={gradients.pill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
    );
}

// The first screen of each tab: the bar is always shown on them.
const TAB_HOME_SCREENS = new Set(['ConversationsList', 'ProfileHome']);

// Floating bar; the active tab sits on a drop of light that slides to it.
export function FloatingTabBar({ state, navigation, descriptors }: Pick<BottomTabBarProps, 'state' | 'navigation' | 'descriptors'>) {
    const insets = useSafeAreaInsets();
    const [width, setWidth] = React.useState(0);
    const { drop, chosen, slideTo } = useDrop(state.index);
    const focusedOptions = state.routes[state.index];
    const nestedState = focusedOptions.state as any;
    const nestedRoute = nestedState?.routes?.[nestedState?.index ?? 0]?.name;
    // Inside a conversation the bar steps aside so the composer has the room.
    // On a list screen (Chats, Perfil) it always shows, however you got there.
    if ((nestedState?.index ?? 0) > 0 && !TAB_HOME_SCREENS.has(nestedRoute)) return null;
    // A screen can ask for the whole height, e.g. while a sheet is open.
    const style = descriptors[focusedOptions.key]?.options.tabBarStyle as { display?: string } | undefined;
    if (style?.display === 'none') return null;

    return (
        <>
        <EdgeCover edge="bottom" middle={barBottom(insets.bottom) + 33} end={barBottom(insets.bottom) + 66} />
        <View pointerEvents="box-none" style={[styles.wrap, { bottom: barBottom(insets.bottom) }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
            <Glass style={styles.bar} frost>
                {width > 0 && <Drop {...drop} step={(width - PAD * 2) / state.routes.length} />}
                {state.routes.map((route, index) => {
                    const focused = state.index === index;
                    return (
                        <TabButton
                            key={route.key}
                            name={route.name}
                            label={descriptors[route.key]?.options.title ?? route.name}
                            focused={chosen === index}
                            onPress={() => {
                                Haptics.selectionAsync();
                                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                                if (focused || event.defaultPrevented) return;
                                slideTo(index);
                                // The bar answers first; a screen can take a moment to open.
                                requestAnimationFrame(() => navigation.navigate(route.name));
                            }}
                        />
                    );
                })}
            </Glass>
        </View>
        </>
    );
}

const styles = themed(() => StyleSheet.create({
    wrap: {
        position: 'absolute', left: 28, right: 28, borderRadius: radius.full,
        boxShadow: `0px 10px 28px ${colors.floatShadow}`,
    },
    bar: { flexDirection: 'row', height: 66, borderRadius: radius.full, alignItems: 'center', paddingHorizontal: PAD },
    tab: { flex: 1, height: 66, alignItems: 'center', justifyContent: 'center', gap: 2 },
    drop: { position: 'absolute', left: PAD, top: PAD, bottom: PAD, borderRadius: radius.full, overflow: 'hidden' },
    label: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textSoft },
    labelActive: { fontFamily: fonts.bold, color: colors.onAccent },
}));
