import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
    AuthCard,
    AuthField,
    AuthMessage,
    AuthPrimaryButton,
    AuthScaffold,
    PrivacyNote,
} from '../components/auth/AuthKit';
import { useUpdateProfile } from '../api/queries';
import { useAuth } from '../context/AuthContext';
import { createRequestGate } from '../utils/authRegistration';
import { getDisplayNameValidationError, normalizeDisplayName } from '../utils/profile';
import { signOutHere } from '../utils/signOut';
import { night as colors } from '../design/tokens';
import { fonts } from '../design/typography';

export default function CompleteProfileScreen() {
    const { user, refreshProfile } = useAuth();
    const { mutateAsync: updateProfile } = useUpdateProfile();
    const [fullName, setFullName] = useState('');
    const [saving, setSaving] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const requestGate = useRef(createRequestGate());

    const handleContinue = async () => {
        if (!requestGate.current.tryStart()) return;
        const normalizedName = normalizeDisplayName(fullName);
        const validationError = getDisplayNameValidationError(normalizedName);

        if (validationError) {
            requestGate.current.finish();
            setMessage(validationError);
            return;
        }

        setMessage(null);
        setSaving(true);
        try {
            await updateProfile({ full_name: normalizedName });
            const refreshed = await refreshProfile();
            if (!refreshed?.full_name) {
                throw new Error('Profile refresh did not return a display name');
            }
        } catch (error: any) {
            console.warn('[Onboarding] profile completion failed', {
                name: error?.name || 'UnknownError',
                status: typeof error?.status === 'number' ? error.status : null,
            });
            setMessage('Tu nombre no se guardó. Inténtalo nuevamente.');
        } finally {
            requestGate.current.finish();
            setSaving(false);
        }
    };

    return (
        <AuthScaffold condensedBrand>
            <View style={styles.intro}>
                <Text style={styles.eyebrow}>ÚLTIMO PASO</Text>
                <Text style={styles.title}>¿Cómo te llamas?</Text>
                <Text style={styles.description}>
                    Así Vorian te saluda y tus contactos te reconocen en las conversaciones.
                </Text>
            </View>

            <AuthCard>
                <View style={styles.profileIcon}>
                    <Ionicons name="person-outline" size={29} color={colors.accentBright} />
                </View>
                {!!user?.email && (
                    <View style={styles.accountPill}>
                        <Ionicons name="checkmark-circle" size={16} color={colors.success} />
                        <Text style={styles.email} numberOfLines={1}>{user.email}</Text>
                    </View>
                )}

                <Text style={styles.label}>Nombre visible</Text>
                <AuthField
                    icon="person-outline"
                    placeholder="Escribe tu nombre"
                    value={fullName}
                    onChangeText={(value) => {
                        setFullName(value);
                        if (message) setMessage(null);
                    }}
                    autoCapitalize="words"
                    autoCorrect={false}
                    autoComplete="name"
                    textContentType="name"
                    maxLength={100}
                    editable={!saving}
                    autoFocus
                    returnKeyType="done"
                    onSubmitEditing={handleContinue}
                    accessibilityLabel="Nombre visible"
                />

                {!!message && <AuthMessage tone="error">{message}</AuthMessage>}

                <AuthPrimaryButton
                    label="Continuar a Vorian"
                    onPress={handleContinue}
                    loading={saving}
                    disabled={saving}
                />

                <Text style={styles.optional}>
                    La foto y el teléfono son opcionales y podrás agregarlos después.
                </Text>

                <Pressable
                    accessibilityRole="button"
                    onPress={async () => {
                        if (!(await signOutHere())) setMessage('No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.');
                    }}
                    disabled={saving}
                    style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}
                >
                    <Ionicons name="swap-horizontal-outline" size={17} color={colors.textSoft} />
                    <Text style={styles.signOutText}>Usar otra cuenta</Text>
                </Pressable>

                <PrivacyNote />
            </AuthCard>
        </AuthScaffold>
    );
}

const styles = StyleSheet.create({
    intro: { alignItems: 'center', paddingHorizontal: 12, marginBottom: 18 },
    eyebrow: { color: colors.accentBright, fontSize: 11, fontFamily: fonts.bold, letterSpacing: 1.6 },
    title: {
        color: colors.text,
        fontSize: 28,
        lineHeight: 34,
        fontFamily: fonts.bold,
        textAlign: 'center',
        marginTop: 6,
    },
    description: {
        fontFamily: fonts.regular,
        color: colors.textSoft,
        fontSize: 15,
        lineHeight: 21,
        textAlign: 'center',
        maxWidth: 350,
        marginTop: 7,
    },
    profileIcon: {
        width: 60,
        height: 60,
        borderRadius: 30,
        alignSelf: 'center',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accentTint,
        marginBottom: 12,
    },
    accountPill: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'center',
        gap: 6,
        maxWidth: '100%',
        backgroundColor: colors.successTint,
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        marginBottom: 18,
    },
    email: { color: colors.success, fontSize: 12, fontFamily: fonts.semibold, flexShrink: 1 },
    label: { color: colors.text, fontSize: 13, fontFamily: fonts.semibold, marginBottom: 8, marginLeft: 2 },
    optional: { fontFamily: fonts.regular, color: colors.textSoft, fontSize: 12, lineHeight: 17, textAlign: 'center', marginTop: 15 },
    signOut: {
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 15,
        marginBottom: -9,
    },
    signOutText: { color: colors.textSoft, fontSize: 13, fontFamily: fonts.semibold },
    pressed: { opacity: 0.7 },
});
