import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAgentConversationTurns } from '../api/query-modules/agent';
import { Glass } from '../design/Glass';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';

// Vorian's last word in a chat, only while it waits for an answer. Otherwise
// the orb in the chat's bar is enough: the same door twice is clutter.
export function pendingQuestion(result: any): string | null {
    if (result?.kind === 'plan') return result.presentation?.summary || 'Vorian preparó una propuesta';
    if (result?.kind === 'clarification') return result.questions?.[0]?.question || 'Vorian necesita una aclaración';
    return result?.pendingActions?.[0]?.summary || null;
}

export function PingActivityCard({ conversationId, onOpen }: { conversationId: string; onOpen: () => void }) {
    const { data } = useAgentConversationTurns(conversationId);
    const latest = data?.turns[data.turns.length - 1];

    const question = pendingQuestion(latest?.result);
    if (!question) return null;
    return (
        <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={`Vorian espera tu respuesta: ${question}`}
            style={styles.wrap}
            onPress={onOpen}
            activeOpacity={0.82}
        >
            <Glass style={styles.card} intensity={40}>
                <View style={styles.iconWrap}><Ionicons name="sparkles" size={15} color={colors.accentBright} /></View>
                <Text style={styles.text} numberOfLines={1}>{question}</Text>
                <Text style={styles.answer}>Responder</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.accentBright} />
            </Glass>
        </TouchableOpacity>
    );
}

const styles = themed(() => StyleSheet.create({
    wrap: { marginHorizontal: space.sm + 2, marginTop: space.sm + 2, marginBottom: space.xs },
    card: {
        padding: space.md - 1,
        borderRadius: radius.xl,
        borderWidth: 1,
        borderColor: colors.bubbleEdge,
        flexDirection: 'row',
        alignItems: 'center',
    },
    iconWrap: {
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accentTint,
        marginRight: space.sm + 1,
    },
    text: { flex: 1, fontFamily: fonts.medium, color: colors.text, fontSize: 13 },
    answer: { fontFamily: fonts.semibold, color: colors.accentBright, fontSize: 13, marginLeft: space.sm, marginRight: 2 },
}));
