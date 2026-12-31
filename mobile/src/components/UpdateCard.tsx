import React from 'react';
import { Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts, type } from '../design/typography';
import { SheetFill, sheetSurface } from '../design/Sheet';

/** «Hay una actualización», in front of whatever screen Vorian opened on. */
export function UpdateCard({ applying, onApply, onLater }: { applying: boolean; onApply: () => void; onLater: () => void }) {
    return (
        <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onLater}>
            <View style={styles.scrim}>
                <View style={styles.card} accessibilityViewIsModal>
                    <SheetFill />
                    <View style={styles.icon}><Ionicons name="sparkles-outline" size={24} color={colors.accentBright} /></View>
                    <Text style={styles.title} accessibilityRole="header">Hay una actualización</Text>
                    <Text style={styles.message}>Ya está descargada. Vorian se cierra y se abre solo, en unos segundos.</Text>
                    <TouchableOpacity style={styles.main} onPress={onApply} disabled={applying} accessibilityRole="button">
                        <Text style={styles.mainText}>{applying ? 'Actualizando…' : 'Actualizar ahora'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.later} onPress={onLater} disabled={applying} accessibilityRole="button">
                        <Text style={styles.laterText}>Más tarde</Text>
                    </TouchableOpacity>
                </View>
            </View>
        </Modal>
    );
}

const styles = themed(() => StyleSheet.create({
    scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: space.xl },
    card: { ...sheetSurface, borderRadius: radius.xl, alignItems: 'center', paddingTop: space.xl, paddingHorizontal: space.xl, paddingBottom: space.md },
    icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: space.md, backgroundColor: colors.accentTint },
    title: { ...type.title, textAlign: 'center' },
    message: { ...type.subhead, textAlign: 'center', marginTop: space.sm, lineHeight: 20 },
    main: { alignSelf: 'stretch', height: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', marginTop: space.xl, backgroundColor: colors.accent },
    mainText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.onAccent },
    later: { alignSelf: 'stretch', height: 46, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
    laterText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.textSoft },
}));
