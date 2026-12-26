import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { EdgeCover, Glass } from './Glass';
import { colors, radius, themed } from './tokens';
import { fonts } from './typography';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
    Chats: ['chatbubbles', 'chatbubbles-outline'],
    Hoy: ['checkmark-circle', 'checkmark-circle-outline'],
    Perfil: ['person-circle', 'person-circle-outline'],
};

// Space a screen leaves at its bottom so its last item clears the bar.
export const TAB_BAR_CLEARANCE = 104;

// The bar floats: it leaves air above the phone's own buttons too.
const barBottom = (inset: number) => Math.max(inset + 8, 12);

function TabButton({ name, label, focused, onPress }: { name: string; label: string; focused: boolean; onPress: () => void }) {
    const pill = useAnimatedStyle(() => ({
        opacity: withSpring(focused ? 1 : 0, { damping: 18 }),
        transform: [{ scale: withSpring(focused ? 1 : 0.6, { damping: 14 }) }],
    }));
    const [active, idle] = ICONS[name] ?? ['ellipse', 'ellipse-outline'];

    return (
        <Pressable
            onPress={onPress}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
        >
            <View style={styles.iconWrap}>
                <Animated.View style={[StyleSheet.absoluteFill, styles.pill, pill]} />
                <Ionicons name={focused ? active : idle} size={23} color={focused ? colors.accentBright : colors.textFaint} />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>{label}</Text>
        </Pressable>
    );
}

// The first screen of each tab: the bar is always shown on them.
const TAB_HOME_SCREENS = new Set(['ConversationsList', 'ProfileHome']);

// Floating bar; the active tab sits on a soft blue tint.
export function FloatingTabBar({ state, navigation, descriptors }: Pick<BottomTabBarProps, 'state' | 'navigation' | 'descriptors'>) {
    const insets = useSafeAreaInsets();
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
        <View pointerEvents="box-none" style={[styles.wrap, { bottom: barBottom(insets.bottom) }]}>
            <Glass style={styles.bar} frost>
                {state.routes.map((route, index) => {
                    const focused = state.index === index;
                    return (
                        <TabButton
                            key={route.key}
                            name={route.name}
                            label={descriptors[route.key]?.options.title ?? route.name}
                            focused={focused}
                            onPress={() => {
                                Haptics.selectionAsync();
                                const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                                if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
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
    bar: { flexDirection: 'row', height: 66, borderRadius: radius.full, alignItems: 'center', justifyContent: 'space-around' },
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
    iconWrap: { width: 58, height: 32, alignItems: 'center', justifyContent: 'center' },
    pill: { borderRadius: radius.full, backgroundColor: colors.accentTint },
    label: { fontFamily: fonts.medium, fontSize: 11.5, color: colors.textFaint },
    labelActive: { fontFamily: fonts.semibold, color: colors.accentBright },
}));
