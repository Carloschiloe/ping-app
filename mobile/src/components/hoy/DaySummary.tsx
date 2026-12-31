import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Reanimated, { FadeInDown } from 'react-native-reanimated';
import { Glass } from '../../design/Glass';
import { colors, space, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';

export type Figure = { value: number; label: string; tone?: 'danger' | 'accent' };

// Two or three figures on one pane, big enough to be read from afar.
export function DaySummary({ figures }: { figures: Figure[] }) {
    return (
        <Reanimated.View entering={FadeInDown.duration(420)}>
            <Glass style={styles.card} tint={colors.glassTintLight}>
                {figures.map(({ value, label, tone }, index) => (
                    <View key={label} accessible accessibilityLabel={`${value} ${label}`} style={[styles.figure, index > 0 && styles.divided]}>
                        <Text
                            style={[styles.value, value > 0 && tone === 'danger' && { color: colors.danger }, value > 0 && tone === 'accent' && { color: colors.accentBright }]}
                            maxFontSizeMultiplier={1.2}
                        >
                            {value}
                        </Text>
                        <Text style={styles.label} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.15}>{label}</Text>
                    </View>
                ))}
            </Glass>
        </Reanimated.View>
    );
}

const styles = themed(() => StyleSheet.create({
    card: { flexDirection: 'row', marginHorizontal: space.lg, marginTop: space.xs, borderRadius: 28, paddingVertical: 14 },
    figure: { flex: 1, alignItems: 'center', paddingHorizontal: 4 },
    divided: { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.separator },
    value: { fontFamily: fonts.extrabold, fontSize: 36, lineHeight: 44, letterSpacing: -1.5, color: colors.text },
    label: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSoft },
}));
