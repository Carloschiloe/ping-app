import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Glass } from './Glass';
import { colors, gradients, radius, themed } from './tokens';
import { fonts } from './typography';

const ICONS: Record<string, [keyof typeof Ionicons.glyphMap, keyof typeof Ionicons.glyphMap]> = {
    Chats: ['chatbubbles', 'chatbubbles-outline'],
    Hoy: ['checkmark-circle', 'checkmark-circle-outline'],
    Perfil: ['person-circle', 'person-circle-outline'],
};

// Space a screen leaves at its bottom so its last item clears the bar.
export const TAB_BAR_CLEARANCE = 96;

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
                <Animated.View style={[StyleSheet.absoluteFill, pill]}>
                    <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.pill} />
                </Animated.View>
                <Ionicons name={focused ? active : idle} size={21} color={focused ? colors.onAccent : colors.textSoft} />
            </View>
            <Text style={[styles.label, focused && styles.labelActive]}>{label}</Text>
        </Pressable>
    );
}

// The first screen of each tab: the bar is always shown on them.
const TAB_HOME_SCREENS = new Set(['ConversationsList', 'ProfileHome']);

// Floating frosted bar with a blue pill under the active tab.
export function FloatingTabBar({ state, navigation, descriptors }: BottomTabBarProps) {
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
        <LinearGradient pointerEvents="none" colors={gradients.tabFade} locations={[0, 0.45, 1]} style={[styles.fade, { height: Math.max(insets.bottom, 12) + 92 }]} />
        <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]}>
            <Glass style={styles.bar} intensity={60} tint={colors.tabBar}>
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
    fade: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    wrap: { position: 'absolute', left: 16, right: 16 },
    bar: { flexDirection: 'row', height: 66, borderRadius: radius.xl, alignItems: 'center', justifyContent: 'space-around' },
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
    iconWrap: { width: 54, height: 32, alignItems: 'center', justifyContent: 'center' },
    pill: { flex: 1, borderRadius: radius.md, shadowColor: colors.accent, shadowOpacity: 0.7, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
    label: { fontFamily: fonts.semibold, fontSize: 11.5, color: colors.textFaint },
    labelActive: { color: colors.text },
}));
