import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, StyleSheet } from 'react-native';
import { notify } from '../../design/ConfirmDialog';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useDeleteAccount } from '../../api/queries';
import { useAuth } from '../../context/AuthContext';
import { clearDeletionReminder, readDeletionReminder, REMINDER_TTL_MS, saveDeletionReminder } from '../../utils/deletionReminder';
import { colors, themed } from '../../design/tokens';
import { fonts } from '../../design/typography';
import { BaseSheet, sheetStyles } from '../safety/BaseSheet';

const CONFIRM_WORD = 'ELIMINAR';
const PENDING_MESSAGE = 'Es posible que parte de tus datos ya se haya borrado. Mantén la sesión abierta y vuelve a intentar la eliminación en unos minutos desde Ajustes.';

function invalidateRevision(revision: { current: number }) {
    revision.current += 1;
}

function isDeletionPending(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'status' in error && error.status === 503;
}

const ERASED = [
    'Tu nombre, teléfono, correo, foto y portada',
    'Tu conversación con Vorian y lo que le pediste recordar',
    'Tu calendario conectado, contactos guardados y avisos',
    'Tu acceso: ya no podrás entrar con esta cuenta',
];

/** Deletes the account after the person types the confirm word. */
export function DeleteAccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
    const deleteAccount = useDeleteAccount();
    const { user, isCurrentAccount } = useAuth();
    const queryClient = useQueryClient();
    const [typed, setTyped] = useState('');
    const [reminder, setReminder] = useState<{ owner: string; expiresAt: number } | null>(null);
    const ownerId = user?.id;
    const revision = useRef(0);

    useEffect(() => {
        if (!visible || !ownerId) return;
        const read = ++revision.current;
        void readDeletionReminder(ownerId).then(expiresAt => {
            if (revision.current === read && isCurrentAccount(ownerId)) {
                setReminder(expiresAt ? { owner: ownerId, expiresAt } : null);
            }
        });
        return () => invalidateRevision(revision);
    }, [visible, ownerId, isCurrentAccount]);

    useEffect(() => {
        if (!visible || !reminder || reminder.owner !== ownerId) return;
        const timer = setTimeout(() => setReminder(null), Math.max(0, reminder.expiresAt - Date.now()));
        return () => clearTimeout(timer);
    }, [visible, ownerId, reminder]);

    const inFlight = useRef(false);
    const close = () => {
        setTyped('');
        onClose();
    };

    const confirmed = typed.trim().toUpperCase() === CONFIRM_WORD;
    const pending = reminder !== null && reminder.owner === ownerId;

    const submit = async () => {
        const owner = user?.id;
        if (!confirmed || !owner || !isCurrentAccount(owner) || inFlight.current) return;
        inFlight.current = true;
        try {
            // Per-call mutation callbacks are dropped when Settings unmounts.
            // Keep the owner check and sign-out attached to the promise itself.
            await deleteAccount.mutateAsync(owner);
        } catch (error) {
            inFlight.current = false;
            if (isDeletionPending(error) && isCurrentAccount(owner)) {
                invalidateRevision(revision);
                const expiresAt = Date.now() + REMINDER_TTL_MS;
                setReminder({ owner, expiresAt });
                void saveDeletionReminder(owner, expiresAt);
            }
            if (isCurrentAccount(owner)) void notify(isDeletionPending(error)
                ? { title: 'Eliminación pendiente', message: PENDING_MESSAGE }
                : { title: 'No se pudo confirmar la eliminación', message: 'Revisa tu conexión y el estado de tu cuenta antes de volver a intentarlo.' });
            return;
        }
        revision.current++;
        void clearDeletionReminder(owner);
        if (!isCurrentAccount(owner)) return;
        close();
        queryClient.clear();
        const result = await supabase.auth.signOut().catch(error => ({ error }));
        if (result.error) {
            if (isCurrentAccount(owner)) void notify({ title: 'Cuenta eliminada', message: 'No se pudo cerrar la sesión en este dispositivo. Vuelve a intentar cerrar sesión desde Perfil.' });
            return;
        }
        void notify({ title: 'Cuenta eliminada', message: 'Tus datos fueron borrados. Gracias por haber usado Vorian.' });
    };

    return (
        <BaseSheet
            visible={visible}
            onClose={close}
            title="Eliminar mi cuenta"
            description={pending ? PENDING_MESSAGE : 'Esto no se puede deshacer.'}
            actionLabel={pending ? 'Reintentar eliminación' : 'Eliminar mi cuenta para siempre'}
            onAction={submit}
            actionDisabled={!confirmed}
            busy={deleteAccount.isPending}
            danger
        >
            <Text style={sheetStyles.label}>Se borra</Text>
            {ERASED.map((line) => (
                <View key={line} style={styles.line}>
                    <View style={styles.dot} />
                    <Text style={styles.lineText}>{line}</Text>
                </View>
            ))}
            <Text style={sheetStyles.label}>Se mantiene</Text>
            <Text style={styles.lineText}>
                Los mensajes y compromisos que compartiste siguen visibles para las otras personas, como «Cuenta eliminada», sin tu nombre ni tu foto.
            </Text>
            <Text style={sheetStyles.label}>Escribe {CONFIRM_WORD} para confirmar</Text>
            <TextInput
                style={sheetStyles.input}
                placeholder={CONFIRM_WORD}
                placeholderTextColor={colors.textFaint}
                value={typed}
                onChangeText={setTyped}
                autoCapitalize="characters"
                autoCorrect={false}
                accessibilityLabel={`Escribe ${CONFIRM_WORD} para confirmar`}
            />
        </BaseSheet>
    );
}

const styles = themed(() => StyleSheet.create({
    line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 6 },
    dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.danger, marginTop: 8 },
    lineText: { flex: 1, fontFamily: fonts.regular, fontSize: 14, lineHeight: 20, color: colors.text },
}));
