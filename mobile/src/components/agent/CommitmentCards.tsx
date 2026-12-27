import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, space, night as nightColors, themed, type Palette } from '../../design/tokens';
import { fonts } from '../../design/typography';
import { isCommitmentOverdue } from '../../utils/commitmentDisplay';
import { getCommitmentPrimaryAction } from '../../utils/commitmentPrimaryAction';
import { dueText, newDateText, otherPersonText } from '../../utils/commitmentWhen';

// Commitments inside Vorian: each on its own line, what and when, instead of
// lost inside a paragraph. Touching one opens it in Pendientes.
export function CommitmentCards({ items, userId, onOpen, onSeeAll, night = false }: {
    items: any[];
    userId?: string | null;
    onOpen: (item: any) => void;
    onSeeAll?: () => void;
    /** Over the voice screen, which is always dark. */
    night?: boolean;
}) {
    const styles = night ? nightStyles : lookStyles;
    const palette = night ? nightColors : colors;
    return (
        <View style={styles.card}>
            {items.map((c, index) => {
                const late = isCommitmentOverdue(c);
                const answer = getCommitmentPrimaryAction(c, userId) === 'accept';
                const newDate = newDateText(c, userId);
                const who = newDate ? null : otherPersonText(c, userId);
                const when = newDate ?? dueText(c.due_at, late);
                return (
                    <TouchableOpacity
                        key={c.id}
                        style={[styles.row, index > 0 && styles.rowLine]}
                        onPress={() => onOpen(c)}
                        activeOpacity={0.7}
                        accessibilityRole="button"
                        accessibilityLabel={[c.title, when, who, answer ? 'Espera tu respuesta' : null].filter(Boolean).join(', ')}
                    >
                        <View style={[styles.dot, late && styles.dotLate, answer && styles.dotAnswer]} />
                        <View style={styles.copy}>
                            <Text style={styles.title} numberOfLines={1}>{c.title}</Text>
                            <Text style={styles.meta} numberOfLines={1}>
                                <Text style={late ? styles.late : undefined}>{when}</Text>
                                {who ? ` · ${who}` : ''}{answer ? <Text style={styles.answer}> · Responder</Text> : null}
                            </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={15} color={palette.textFaint} />
                    </TouchableOpacity>
                );
            })}
            {!!onSeeAll && (
                <TouchableOpacity style={[styles.all, styles.rowLine]} onPress={onSeeAll} accessibilityRole="button">
                    <Text style={styles.allText}>Ver todos mis pendientes</Text>
                </TouchableOpacity>
            )}
        </View>
    );
}

const build = (colors: Palette) => StyleSheet.create({
    card: {
        alignSelf: 'stretch', borderRadius: radius.lg, overflow: 'hidden',
        backgroundColor: colors.glassDim, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 58, paddingHorizontal: space.lg, paddingVertical: 9 },
    rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.separator },
    dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.silver },
    dotLate: { backgroundColor: colors.danger },
    dotAnswer: { backgroundColor: colors.silver },
    copy: { flex: 1, gap: 2 },
    title: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    meta: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft },
    late: { fontFamily: fonts.semibold, color: colors.danger },
    answer: { fontFamily: fonts.semibold, color: colors.accentBright },
    all: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
    allText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accentBright },
});
const lookStyles = themed(() => build(colors));
const nightStyles = build(nightColors);
