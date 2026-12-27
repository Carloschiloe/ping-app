import React, { useEffect } from 'react';
import { BackHandler, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../../design/Glass';
import { colors, space, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';

interface SelectionBarProps {
    count: number;
    canDelete: boolean;
    onCancel: () => void;
    onForward: () => void;
    onDelete: () => void;
}

// Takes the place of the chat's header while messages are being picked. The
// phone's back button leaves the picking, not the chat.
export function SelectionBar({ count, canDelete, onCancel, onForward, onDelete }: SelectionBarProps) {
    const insets = useSafeAreaInsets();
    useEffect(() => {
        const back = BackHandler.addEventListener('hardwareBackPress', () => { onCancel(); return true; });
        return () => back.remove();
    }, [onCancel]);

    return (
        <Glass style={[styles.bar, { marginTop: insets.top + space.xs }]} frost>
            <TouchableOpacity onPress={onCancel} style={styles.button} accessibilityRole="button" accessibilityLabel="Salir de la selección">
                <Ionicons name="close" size={24} color={colors.text} />
            </TouchableOpacity>
            <Text style={styles.count} numberOfLines={1}>{count === 1 ? '1 seleccionado' : `${count} seleccionados`}</Text>
            <TouchableOpacity onPress={onForward} style={styles.button} accessibilityRole="button" accessibilityLabel="Reenviar seleccionados">
                <Ionicons name="arrow-redo-outline" size={22} color={colors.accentBright} />
            </TouchableOpacity>
            <TouchableOpacity
                disabled={!canDelete}
                onPress={onDelete}
                style={[styles.button, !canDelete && styles.off]}
                accessibilityRole="button"
                accessibilityLabel="Eliminar seleccionados"
            >
                <Ionicons name="trash-outline" size={22} color={colors.danger} />
            </TouchableOpacity>
        </Glass>
    );
}

const styles = themed(() => StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: space.sm + 2,
        height: 60,
        paddingHorizontal: 6,
        borderRadius: 30,
        borderWidth: 1,
        borderColor: colors.bubbleEdge,
    },
    button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
    count: { flex: 1, fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
    off: { opacity: 0.35 },
}));
