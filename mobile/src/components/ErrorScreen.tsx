import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { GlassBackdrop } from '../design/Glass';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts, type } from '../design/typography';
import { reportAppError } from '../utils/appTelemetry';

/**
 * A screen that fails while it is drawn takes the whole app with it: it stayed
 * blank, and nobody was told. Here the failure is reported and there is a way back.
 */
export class ErrorScreen extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
    state = { failed: false };

    static getDerivedStateFromError() {
        return { failed: true };
    }

    componentDidCatch(error: unknown) {
        reportAppError(error, 'Pantalla que no abrió');
    }

    render() {
        if (!this.state.failed) return this.props.children;
        return (
            <GlassBackdrop>
                <View style={styles.content}>
                    <View style={styles.icon}><Ionicons name="alert-circle-outline" size={30} color={colors.accentBright} /></View>
                    <Text style={styles.title} accessibilityRole="header">Algo no funcionó</Text>
                    <Text style={styles.message}>Tus chats y pendientes están a salvo. Vuelve a entrar para seguir.</Text>
                    <TouchableOpacity style={styles.button} onPress={() => this.setState({ failed: false })} accessibilityRole="button">
                        <Text style={styles.buttonText}>Volver a mis chats</Text>
                    </TouchableOpacity>
                </View>
            </GlassBackdrop>
        );
    }
}

const styles = themed(() => StyleSheet.create({
    content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl },
    icon: { width: 64, height: 64, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentTint, marginBottom: space.lg },
    title: { ...type.title, textAlign: 'center' },
    message: { ...type.subhead, textAlign: 'center', lineHeight: 21, marginTop: space.sm },
    button: { height: 50, paddingHorizontal: space.xxl, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent, marginTop: space.xl },
    buttonText: { fontFamily: fonts.semibold, fontSize: 16, color: colors.onAccent },
}));
