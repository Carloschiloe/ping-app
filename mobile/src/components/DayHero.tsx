import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { FadeInDown, useAnimatedReaction, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Glass } from '../design/Glass';
import { PingOrb } from '../design/PingOrb';
import { colors, gradients, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { greetingFor } from '../utils/briefingAlarm';
import { dayDetail, dayHeadline, type DayFigures } from '../utils/dayFigures';

type DayHeroProps = {
    firstName?: string | null;
    // Null while they are not known: the card greets and claims nothing.
    figures: DayFigures | null;
    // How far the list has scrolled.
    scroll: SharedValue<number>;
    // The sphere rests while the screen is not in front.
    paused: boolean;
    onTalk: () => void;
    onSeeDay: () => void;
};

// By then the sphere has gone under the header of the screen.
const GONE = 120;
export function useHeroGone(scroll: SharedValue<number>): boolean {
    const [gone, setGone] = React.useState(false);
    useAnimatedReaction(() => scroll.value > GONE, (now, was) => { if (now !== was) scheduleOnRN(setGone, now); });
    return gone;
}

// Its own component, so that resting it does not draw the card again.
function HeroOrb({ scroll, paused }: { scroll: SharedValue<number>; paused: boolean }) {
    const gone = useHeroGone(scroll);
    return <View pointerEvents="none" style={styles.orb}><PingOrb size={ORB} paused={paused || gone} /></View>;
}

// Vorian opens the app: the sphere, how the day stands and one button to talk.
export const DayHero = React.memo(function DayHero({ firstName, figures, scroll, paused, onTalk, onSeeDay }: DayHeroProps) {
    const hello = `${greetingFor(new Date().getHours())}${firstName ? `, ${firstName}` : ''}`;
    const detail = figures && dayDetail(figures);
    return (
        <Reanimated.View entering={FadeInDown.duration(520)} style={styles.wrap}>
            <Glass style={styles.card} tint={colors.glassTintLight}>
                <LinearGradient pointerEvents="none" colors={gradients.heroGlow} start={{ x: 1, y: 0 }} end={{ x: 0.1, y: 0.9 }} style={StyleSheet.absoluteFill} />
                <HeroOrb scroll={scroll} paused={paused} />
                <View style={styles.words}>
                    <Text style={styles.hello} numberOfLines={1}>{hello}</Text>
                    <Text style={styles.headline} numberOfLines={3}>{figures ? dayHeadline(figures) : '¿En qué te ayudo?'}</Text>
                    {!!detail && <Text style={styles.detail} numberOfLines={1}>{detail}</Text>}
                </View>
                <View style={styles.actions}>
                    <Pressable
                        onPress={() => { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); onTalk(); }}
                        style={({ pressed }) => [styles.talk, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel="Hablar con Vorian"
                    >
                        <LinearGradient colors={gradients.pill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                        <Ionicons name="mic" size={18} color={colors.onAccent} />
                        <Text style={styles.talkText}>Hablar</Text>
                    </Pressable>
                    <Pressable
                        onPress={() => { Haptics.selectionAsync(); onSeeDay(); }}
                        style={({ pressed }) => [styles.see, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel="Ver mis pendientes"
                    >
                        <Text style={styles.seeText}>Ver mi día</Text>
                    </Pressable>
                </View>
            </Glass>
        </Reanimated.View>
    );
});

const ORB = 176;

const styles = themed(() => StyleSheet.create({
    wrap: { marginHorizontal: space.lg, marginTop: space.xs, marginBottom: space.lg },
    card: { borderRadius: 32, padding: space.xl, minHeight: 196, justifyContent: 'space-between' },
    // It leans out of the corner, as if the card could not hold it.
    orb: { position: 'absolute', right: -26, top: -18, width: ORB, height: ORB },
    words: { paddingRight: 118 },
    hello: { fontFamily: fonts.medium, fontSize: 14.5, color: colors.textSoft },
    headline: { fontFamily: fonts.bold, fontSize: 25, lineHeight: 30, letterSpacing: -0.7, color: colors.text, marginTop: 4 },
    detail: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSoft, marginTop: 6 },
    actions: { flexDirection: 'row', gap: 10, marginTop: space.lg },
    talk: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 44, paddingHorizontal: 20, borderRadius: radius.full, overflow: 'hidden' },
    talkText: { fontFamily: fonts.bold, fontSize: 15, color: colors.onAccent },
    see: { height: 44, paddingHorizontal: 18, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glassRaised, borderWidth: 1, borderColor: colors.glassBorder },
    seeText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    pressed: { transform: [{ scale: 0.95 }] },
}));
