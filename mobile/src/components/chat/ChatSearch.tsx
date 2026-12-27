import React, { useEffect, useState } from 'react';
import { BackHandler, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Glass } from '../../design/Glass';
import { colors, space, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';

/** In place of the chat's header. The phone's back button leaves the search, not the chat. */
export function ChatSearchField({ query, onChange, onClose }: { query: string; onChange: (text: string) => void; onClose: () => void }) {
    const insets = useSafeAreaInsets();
    useEffect(() => {
        const back = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
        return () => back.remove();
    }, [onClose]);

    return (
        <Glass style={[styles.bar, { marginTop: insets.top + space.xs }]} frost>
            <TouchableOpacity onPress={onClose} style={styles.button} accessibilityRole="button" accessibilityLabel="Cerrar la búsqueda">
                <Ionicons name="chevron-back" size={26} color={colors.text} />
            </TouchableOpacity>
            <TextInput
                style={styles.input}
                value={query}
                onChangeText={onChange}
                placeholder="Buscar en este chat"
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.accent}
                accessibilityLabel="Buscar en este chat"
                returnKeyType="search"
                autoCorrect={false}
                maxLength={100}
                autoFocus
            />
            {query.length > 0 && (
                <TouchableOpacity onPress={() => onChange('')} style={styles.button} accessibilityRole="button" accessibilityLabel="Limpiar búsqueda">
                    <Ionicons name="close-circle" size={20} color={colors.textFaint} />
                </TouchableOpacity>
            )}
        </Glass>
    );
}

interface StepsProps {
    status: string;
    canOlder: boolean;
    canNewer: boolean;
    onOlder: () => void;
    onNewer: () => void;
    onRetry?: () => void;
}

/** In place of the composer: where you are among the results, and the arrows. */
export function ChatSearchSteps({ status, canOlder, canNewer, onOlder, onNewer, onRetry }: StepsProps) {
    const insets = useSafeAreaInsets();
    // The keyboard already covers the phone's navigation bar.
    const [typing, setTyping] = useState(false);
    useEffect(() => {
        const show = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
        const hide = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
        return () => { show.remove(); hide.remove(); };
    }, []);

    const arrow = (icon: 'chevron-up' | 'chevron-down', label: string, on: boolean, press: () => void) => (
        <TouchableOpacity
            onPress={press}
            disabled={!on}
            style={[styles.arrow, !on && styles.off]}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: !on }}
        >
            <Ionicons name={icon} size={22} color={colors.text} />
        </TouchableOpacity>
    );

    return (
        <View style={{ paddingBottom: typing ? space.sm : Math.max(insets.bottom, 12) }}>
            <Glass style={styles.steps} frost>
                <Text style={styles.status} numberOfLines={1} accessibilityLiveRegion="polite">{status}</Text>
                {onRetry ? (
                    <TouchableOpacity onPress={onRetry} style={styles.retry} accessibilityRole="button">
                        <Text style={styles.retryText}>Reintentar</Text>
                    </TouchableOpacity>
                ) : (
                    <>
                        {arrow('chevron-up', 'Resultado anterior en el tiempo', canOlder, onOlder)}
                        {arrow('chevron-down', 'Resultado más reciente', canNewer, onNewer)}
                    </>
                )}
            </Glass>
        </View>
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
    input: { flex: 1, height: 48, paddingVertical: 0, fontFamily: fonts.medium, fontSize: 16.5, color: colors.text },
    steps: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        marginHorizontal: space.sm + 2,
        height: 58,
        paddingLeft: 20,
        paddingRight: 7,
        borderRadius: 29,
        borderWidth: 1,
        borderColor: colors.bubbleEdge,
    },
    status: { flex: 1, fontFamily: fonts.semibold, fontSize: 15.5, color: colors.text },
    arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glassRaised },
    off: { opacity: 0.35 },
    retry: { height: 44, justifyContent: 'center', paddingHorizontal: space.md },
    retryText: { fontFamily: fonts.bold, fontSize: 14.5, color: colors.accentBright },
}));
