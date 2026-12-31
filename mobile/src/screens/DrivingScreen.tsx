import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { GlassBackdrop, Glass } from '../design/Glass';
import { PingOrb } from '../design/PingOrb';
import { night as colors, nightGradients as gradients, radius, space } from '../design/tokens';
import { fonts, nightType as type } from '../design/typography';
import { useAuth } from '../context/AuthContext';
import { useStayAwake } from '../hooks/useStayAwake';
import {
    canBeCalled, drivingModeAvailable, getDrivingState, onDrivingState, simulateIncoming, startDriving, stopDriving, type DrivingState,
} from '../utils/drivingMode';

// Driving mode: turned on here before driving. Then the phone goes away with
// the screen locked and everything happens by voice, through the car.

const STATUS: Record<DrivingState['phase'], string> = {
    off: 'Apagado',
    idle: 'Esperando mensajes',
    speaking: 'Vorian está hablando',
    listening: 'Te escucho',
    thinking: 'Pensando',
    playing: 'Reproduciendo el audio',
    calling: 'Llamando',
};

const ROUTE: Record<DrivingState['route'], string> = {
    bluetooth: 'Parlantes y micrófono del auto',
    bluetooth_music: 'Parlantes del auto · micrófono del teléfono',
    phone: 'Parlante y micrófono del teléfono',
};

export default function DrivingScreen({ navigation }: any) {
    const insets = useSafeAreaInsets();
    const { user } = useAuth();
    const [state, setState] = useState<DrivingState>(getDrivingState());
    const [starting, setStarting] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const available = drivingModeAvailable();
    const on = state.phase !== 'off';

    useEffect(() => onDrivingState(setState), []);
    // With this on the screen it stays lit: a call asked for by voice only opens that way.
    useStayAwake('vorian-driving', on);

    const start = async () => {
        if (!user?.id || starting) return;
        setProblem(null);
        setStarting(true);
        try {
            let permission = await getRecordingPermissionsAsync();
            if (!permission.granted && permission.canAskAgain) permission = await requestRecordingPermissionsAsync();
            if (!permission.granted) {
                setProblem('Vorian necesita el micrófono para escucharte mientras manejas.');
                return;
            }
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            const ok = await startDriving(user.id);
            if (!ok) setProblem(getDrivingState().error ?? 'No se pudo activar el modo conducir.');
        } finally {
            setStarting(false);
        }
    };

    const stop = () => {
        void Haptics.selectionAsync();
        void stopDriving('screen');
    };

    const orbState = state.phase === 'listening' || state.phase === 'thinking' || state.phase === 'speaking' ? state.phase : 'idle';

    return (
        <GlassBackdrop night moving={on}>
            <ScrollView style={styles.scroll} contentContainerStyle={[styles.page, { paddingTop: insets.top + space.lg, paddingBottom: space.lg }]}>
                <View style={styles.top}>
                    <Text style={type.overline}>VORIAN</Text>
                    <Pressable onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Volver" hitSlop={12}>
                        <Glass style={styles.close}>
                            <Ionicons name="chevron-down" size={22} color={colors.text} />
                        </Glass>
                    </Pressable>
                </View>
                <Text style={[type.display, styles.title]}>Modo conducir</Text>

                <View style={styles.orbArea}>
                    <PingOrb size={on ? 168 : 132} state={orbState} paused={!on} />
                    <View style={styles.carBadge}>
                        <Ionicons name="car-sport" size={20} color={colors.accentBright} />
                    </View>
                </View>

                {on ? (
                    <>
                        <Text style={styles.status}>{state.phase === 'idle' && canBeCalled() ? 'Di «Vorian» y pídeme' : STATUS[state.phase]}</Text>
                        {!!state.line && <Text style={styles.line} numberOfLines={4}>«{state.line}»</Text>}
                        {!!state.heard && <Text style={styles.heard} numberOfLines={2}>{state.phase === 'idle' ? 'Oigo' : 'Entendí'}: {state.heard}</Text>}
                        {!!state.error && <Text style={styles.problem}>{state.error}</Text>}

                        <Glass style={styles.card}>
                            {canBeCalled() && <Row icon="mic-outline" text="«Vorian, llama a Ana», «Vorian, dile a Ana que voy atrasado» o «Vorian, ¿qué tengo hoy?»." />}
                            <Row icon="lock-closed-outline" text="Ya puedes bloquear la pantalla y guardar el teléfono." />
                            <Row icon="volume-high-outline" text={ROUTE[state.route]} />
                            {state.later.length > 0 && (
                                <Row icon="time-outline" text={`Para después: ${state.later.join(', ')}`} />
                            )}
                        </Glass>

                        {__DEV__ && (
                            <Pressable
                                onPress={() => void simulateIncoming({
                                    id: `prueba-${Date.now()}`, conversationId: '00000000-0000-0000-0000-000000000000',
                                    senderName: 'Prueba Vorian', kind: 'text',
                                    text: '[PRUEBA] Hola, ¿nos juntamos mañana a las 5 de la tarde en la oficina?',
                                })}
                                style={styles.devLink}
                            >
                                <Text style={styles.devText}>Probar con un mensaje de ejemplo</Text>
                            </Pressable>
                        )}
                    </>
                ) : (
                    <>
                        {/* Why it turned itself off. */}
                        {!!state.error && !problem && <Text style={styles.problem}>{state.error}</Text>}
                        <Glass style={styles.card}>
                            <Row icon="chatbubble-ellipses-outline" text="Cuando te escriban en Vorian, te digo quién es y te ofrezco leer el mensaje o poner el audio." />
                            {canBeCalled() && <Row icon="send-outline" text="Tú también puedes empezar: «Vorian, llama a Ana» o «Vorian, dile que voy atrasado»." />}
                            <Row icon="calendar-outline" text="Si hay algo para agendar, te lo propongo." />
                            <Row icon="mic-outline" text="Respondes con la voz. Nada se envía ni se agenda sin tu «sí»." />
                            <Row icon="time-outline" text="Di «después» y sigues manejando tranquilo." />
                        </Glass>
                    </>
                )}
            </ScrollView>
            {/* Always in sight, above the phone's own buttons: inside the page it ended up under them. */}
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.md) + space.md }]}>
                {on ? (
                    <Pressable onPress={stop} accessibilityRole="button" style={({ pressed }) => [styles.stop, pressed && styles.pressed]}>
                        <Glass style={styles.stopGlass}>
                            <Ionicons name="stop-circle-outline" size={22} color={colors.text} />
                            <Text style={styles.stopText}>Terminar</Text>
                        </Glass>
                    </Pressable>
                ) : (
                    <>
                        {!available && (
                            <Text style={styles.problem}>El modo conducir llega con la próxima versión de la app.</Text>
                        )}
                        {!!problem && <Text style={styles.problem}>{problem}</Text>}
                        <Pressable
                            onPress={start}
                            disabled={!available || starting}
                            accessibilityRole="button"
                            style={({ pressed }) => [styles.startWrap, (!available || starting) && styles.disabled, pressed && styles.pressed]}
                        >
                            <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.start}>
                                <Ionicons name="car-sport" size={22} color={colors.onAccent} />
                                <Text style={styles.startText}>{starting ? 'Activando…' : 'Empezar a manejar'}</Text>
                            </LinearGradient>
                        </Pressable>
                        <Text style={styles.hint}>Conecta el teléfono al auto por Bluetooth antes de empezar.</Text>
                    </>
                )}
            </View>
        </GlassBackdrop>
    );
}

function Row({ icon, text }: { icon: any; text: string }) {
    return (
        <View style={styles.row}>
            <Ionicons name={icon} size={20} color={colors.accentBright} style={styles.rowIcon} />
            <Text style={styles.rowText}>{text}</Text>
        </View>
    );
}

const styles = StyleSheet.create({
    scroll: { flex: 1 },
    footer: { paddingHorizontal: space.xl, paddingTop: space.md },
    page: { flexGrow: 1, paddingHorizontal: space.xl },
    top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    close: { width: 40, height: 40, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    title: { marginTop: space.sm },
    orbArea: { alignItems: 'center', justifyContent: 'center', marginVertical: space.xxl, minHeight: 180 },
    carBadge: {
        position: 'absolute', bottom: 0, width: 40, height: 40, borderRadius: radius.full,
        alignItems: 'center', justifyContent: 'center', backgroundColor: colors.glassDim,
        borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    status: { ...type.title, textAlign: 'center' },
    line: { ...type.body, color: colors.textSoft, textAlign: 'center', marginTop: space.md, lineHeight: 22 },
    heard: { ...type.caption, color: colors.accentBright, textAlign: 'center', marginTop: space.sm },
    card: { borderRadius: radius.lg, padding: space.lg, gap: space.md, marginTop: space.xl, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder },
    row: { flexDirection: 'row', alignItems: 'flex-start' },
    rowIcon: { marginRight: space.md, marginTop: 1 },
    rowText: { ...type.subhead, flex: 1, lineHeight: 20 },
    startWrap: { borderRadius: radius.full, overflow: 'hidden' },
    start: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.lg },
    startText: { fontFamily: fonts.semibold, fontSize: 17, color: colors.onAccent },
    stop: { borderRadius: radius.full, overflow: 'hidden' },
    stopGlass: {
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: space.lg,
        borderRadius: radius.full, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassEdge,
    },
    stopText: { fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
    hint: { ...type.caption, color: colors.textFaint, textAlign: 'center', marginTop: space.md },
    problem: { ...type.subhead, color: colors.warning, textAlign: 'center', marginVertical: space.md },
    disabled: { opacity: 0.5 },
    pressed: { opacity: 0.85 },
    devLink: { alignSelf: 'center', marginTop: space.lg, padding: space.sm },
    devText: { ...type.caption, color: colors.textFaint, textDecorationLine: 'underline' },
});
