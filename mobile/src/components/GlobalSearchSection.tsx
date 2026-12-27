import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CachedImage } from '../design/CachedImage';
import { MarkedText } from '../design/MarkedText';
import { avatarGradient } from '../design/ScreenHeader';
import { colors, space, themed } from '../design/tokens';
import { fonts, type } from '../design/typography';
import type { SearchRow, SearchSection } from '../utils/globalSearch';
import { groupInitialsOf, initialsOf } from '../utils/initials';

type GlobalSearchSectionProps = {
    section: SearchSection;
    searchQuery: string;
    onPress: (row: SearchRow) => void;
};

export function GlobalSearchSection({ section, searchQuery, onPress }: GlobalSearchSectionProps) {
    return (
        <View style={styles.section}>
            <Text style={styles.title}>{section.title} · {section.rows.length}</Text>
            {section.rows.map((row) => (
                <TouchableOpacity key={row.id} style={styles.row} onPress={() => onPress(row)} accessibilityRole="button">
                    <RowPicture row={row} />
                    <View style={styles.info}>
                        <Text style={styles.name} numberOfLines={1}>
                            {row.kind === 'message' ? row.name : <MarkedText text={row.name} query={searchQuery} />}
                        </Text>
                        {!!row.line && (
                            <Text style={styles.line} numberOfLines={1}>
                                {row.kind === 'message' ? <MarkedText text={row.line} query={searchQuery} /> : row.line}
                            </Text>
                        )}
                    </View>
                    {!!row.date && <Text style={styles.date}>{row.date}</Text>}
                </TouchableOpacity>
            ))}
        </View>
    );
}

function RowPicture({ row }: { row: SearchRow }) {
    if (row.avatarUrl) return <CachedImage uri={row.avatarUrl} style={styles.avatar} />;
    if (row.kind === 'commitment') {
        return <View style={[styles.avatar, styles.sign]}><Ionicons name="checkmark-circle-outline" size={23} color={colors.accentBright} /></View>;
    }
    const chat = row.pictureName || row.name;
    return (
        <LinearGradient colors={avatarGradient(chat)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
            {row.isSelf
                ? <Ionicons name="bookmark" size={19} color={colors.avatarIcon} />
                : <Text style={styles.initials}>{row.isGroup ? groupInitialsOf(chat) : initialsOf(chat)}</Text>}
        </LinearGradient>
    );
}

const styles = themed(() => StyleSheet.create({
    section: { marginTop: space.md },
    title: { ...type.overline, marginHorizontal: space.xl, marginBottom: space.xs },
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space.xl, minHeight: 64 },
    avatar: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    sign: { backgroundColor: colors.accentTint },
    initials: { fontFamily: fonts.bold, fontSize: 16, color: colors.avatarInk },
    info: { flex: 1 },
    name: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text },
    line: { fontFamily: fonts.regular, fontSize: 14.5, color: colors.textSoft, marginTop: 2 },
    date: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textFaint, alignSelf: 'flex-start', marginTop: 14 },
}));
