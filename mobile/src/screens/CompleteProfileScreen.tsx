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
import { getDisplayNameValidationError, normalizeDisplayName, ownPhone } from '../utils/profile';
import { signOutHere } from '../utils/signOut';
import { night as colors } from '../design/tokens';
import { fonts } from '../design/typography';

export default function CompleteProfileScreen() {
    const { user, profile, refreshProfile } = useAuth();
    const { mutateAsync: updateProfile } = useUpdateProfile();
    // Accounts from before the number was required already have a name.
    const hasName = !!profile?.full_name?.trim();
    const [fullName, setFullName] = useState(profile?.full_name ?? '');
    const [phone, setPhone] = useState(profile?.phone ?? '');
    const number = ownPhone(phone);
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

        if (!number.phone) {
            requestGate.current.finish();
            setMessage(phone.trim() ? `Revisa tu celular. ${number.hint}` : 'Escribe tu celular.');
            return;
        }

        setMessage(null);
        setSaving(true);
        try {
            await updateProfile({ full_name: normalizedName, phone: number.phone });
            const refreshed = await refreshProfile();
            if (!refreshed?.full_name || !refreshed.phone) {
                throw new Error('Profile refresh did not return the name and number');
            }
        } catch (error: any) {
            console.warn('[Onboarding] profile completion failed', {
                name: error?.name || 'UnknownError',
                status: typeof error?.status === 'number' ? error.status : null,
            });
            setMessage(error?.status >= 400 && error.status < 500 && error.message ? error.message : 'No se guardó. Revisa tu conexión e inténtalo nuevamente.');
        } finally {
            requestGate.current.finish();
            setSaving(false);
        }
    };

    return (
        <AuthScaffold condensedBrand>
            <View style={styles.intro}>
                <Text style={styles.eyebrow}>ÚLTIMO PASO</Text>
                <Text style={styles.title}>{hasName ? 'Agrega tu celular' : 'Tu nombre y tu celular'}</Text>
                <Text style={styles.description}>
                    Con tu número, quienes te tienen en su agenda te encuentran en Vorian.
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
                    autoFocus={!hasName}
                    accessibilityLabel="Nombre visible"
                />

                <Text style={styles.label}>Celular</Text>
                <AuthField
                    icon="call-outline"
                    placeholder="9 1234 5678"
                    value={phone}
                    onChangeText={(value) => {
                        setPhone(value);
                        if (message) setMessage(null);
                    }}
                    keyboardType="phone-pad"
                    autoComplete="tel"
                    textContentType="telephoneNumber"
                    maxLength={22}
                    editable={!saving}
                    autoFocus={hasName}
                    returnKeyType="done"
                    onSubmitEditing={handleContinue}
                    accessibilityLabel="Celular"
                />
                <Text style={[styles.phoneHint, !!number.phone && styles.phoneReady]} accessibilityLiveRegion="polite">{number.hint}</Text>

                {!!message && <AuthMessage tone="error">{message}</AuthMessage>}

                <AuthPrimaryButton
                    label="Continuar a Vorian"
                    onPress={handleContinue}
                    loading={saving}
                    disabled={saving}
                />

                <Text style={styles.optional}>
                    ¿Tu número es de otro país? Escríbelo con + y su código.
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
    phoneHint: { fontFamily: fonts.regular, color: colors.textSoft, fontSize: 13, lineHeight: 18, marginTop: -4, marginBottom: 12, marginLeft: 2 },
    phoneReady: { color: colors.success, fontFamily: fonts.semibold },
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
