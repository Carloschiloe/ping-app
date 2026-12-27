import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { splitByMatch } from '../utils/searchText';
import { colors, themed } from './tokens';
import { fonts } from './typography';

/** A text with what was searched marked in gold; `current` is the result in view. */
export function MarkedText({ text, query, current = false }: { text: string; query: string; current?: boolean }) {
    if (!query) return <>{text}</>;
    return (
        <>
            {splitByMatch(text, query).map((part, i) => part.hit
                ? <Text key={i} style={current ? styles.now : styles.hit}>{part.text}</Text>
                : part.text)}
        </>
    );
}

const styles = themed(() => StyleSheet.create({
    hit: { backgroundColor: colors.found },
    now: { backgroundColor: colors.foundNow, color: colors.foundInk, fontFamily: fonts.bold },
}));
