import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, space, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';
import { BaseSheet } from '../safety/BaseSheet';

interface GroupMemberSheetProps {
    member: any | null;
    onClose: () => void;
    onToggleAdmin: (member: any) => void;
    onRemove: (member: any) => void;
}

/** What an admin can do with one person of the group. */
export function GroupMemberSheet({ member, onClose, onToggleAdmin, onRemove }: GroupMemberSheetProps) {
    const isAdmin = member?.role === 'admin';
    // The sheet goes first: the question that follows opens in a window of its own.
    const choose = (action: (member: any) => void) => () => { onClose(); action(member); };

    return (
        <BaseSheet visible={!!member} onClose={onClose} title={member?.full_name || member?.email || ''}>
            <TouchableOpacity style={styles.row} onPress={choose(onToggleAdmin)} accessibilityRole="button">
                <View style={styles.icon}><Ionicons name={isAdmin ? 'shield-outline' : 'shield-checkmark-outline'} size={20} color={colors.accentBright} /></View>
                <Text style={styles.label}>{isAdmin ? 'Quitar como administrador' : 'Hacer administrador'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.row} onPress={choose(onRemove)} accessibilityRole="button">
                <View style={[styles.icon, styles.iconDanger]}><Ionicons name="person-remove-outline" size={20} color={colors.danger} /></View>
                <Text style={[styles.label, styles.labelDanger]}>Sacar del grupo</Text>
            </TouchableOpacity>
        </BaseSheet>
    );
}

const styles = themed(() => StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56 },
    icon: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentTint },
    iconDanger: { backgroundColor: colors.dangerTint },
    label: { flex: 1, fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    labelDanger: { color: colors.danger },
}));
