import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import Reanimated, { FadeIn } from 'react-native-reanimated';
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { setMicBusy } from '../../utils/micBusy';
import * as Localization from 'expo-localization';
import { getAuthHeaders, API_URL } from '../../api/client';
import { getDeviceTimeZone } from '../../utils/timeZone';
import { createEphemeralUuid } from '../../utils/voiceSession';
import { buildCallPageOriginWhitelist, isCallPageUrl } from '../../utils/callBridge';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useAuth } from '../../context/AuthContext';
import { night as colors, nightGradients as gradients, radius, space } from '../../design/tokens';
import { fonts, nightType as type } from '../../design/typography';
import { GlassBackdrop } from '../../design/Glass';
import { briefingAttended, dismissBriefingAlarm, insistBriefing } from '../../../modules/vorian-alarm';
import type { WakeWords } from '../../utils/briefingAlarm';
import { CommitmentCards } from './CommitmentCards';

// The voice page draws over the app's own glass background, keeping only its blue glow.
const SEE_THROUGH_PAGE = `(function(){var add=function(){var s=document.createElement('style');s.textContent='html,body{background:radial-gradient(120% 60% at 50% 46%,${colors.accentTint},transparent 60%) transparent!important}';document.head.appendChild(s)};if(document.head)add();else document.addEventListener('DOMContentLoaded',add);})();`;

interface LiveVoiceSessionProps {
    visible: boolean;
    conversationId?: string;
    /** Show without the fade, for when Ping opens straight into voice. */
    instant?: boolean;
    /** The day's summary, said out loud instead of the usual hello. */
    briefing?: string;
    /** The alarm rang: ask first, and come back later if nobody answers. */
    wake?: WakeWords;
    /** `write` when the user chose to keep going by text, `farewell` when they said goodbye, `pending` to see their commitments, `leave` otherwise. */
    onClose: (reason: LiveVoiceCloseReason) => void;
    /** What matters most now, in view while talking. Left out over a locked phone. */
    important?: any[];
    /** Which one was touched, or none for the whole list; the session then closes with `pending`. */
    onOpenPending?: (item?: any) => void;
}

const UNATTENDED_ERROR_MS = 2 * 60_000;

export type LiveVoiceCloseReason = 'leave' | 'write' | 'farewell' | 'pending';

type LiveConfig = {
    apiUrl: string;
    authorization: string;
    protocolVersion: number;
    handshakeId: string;
    conversationId?: string;
    voiceSessionId: string;
    deviceSessionId: string;
    locale: string;
    timezone: string;
    firstName?: string;
    canSwitchToText: boolean;
    briefing?: string;
    wake?: WakeWords;
};

type LiveVoiceWebViewMessage = {
    type?: string;
    stage?: string;
    details?: {
        errorCode?: string;
    };
};

function voiceLocale(): string {
    try {
        const locale = Localization.getLocales?.()[0];
        const candidate = locale?.languageTag
            || (locale?.languageCode ? (locale.regionCode ? `${locale.languageCode}-${locale.regionCode}` : locale.languageCode) : null);
        if (candidate && /^es(?:-|$)/i.test(candidate)) return candidate;
    } catch { /* fallback below */ }
    return 'es-CL';
}

const KEEP_AWAKE_TAG = 'vorian-live-voice';

export function LiveVoiceSession({ visible, conversationId, instant = false, briefing, wake, onClose, important, onOpenPending }: LiveVoiceSessionProps) {
    const insets = useSafeAreaInsets();
    const { profile, user } = useAuth();
    const [authorization, setAuthorization] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [microphoneCanAskAgain, setMicrophoneCanAskAgain] = useState(true);
    const [microphoneReady, setMicrophoneReady] = useState(false);
    const [sessionKey, setSessionKey] = useState(0);
    const webViewRef = useRef<WebView>(null);
    const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const closeReasonRef = useRef<LiveVoiceCloseReason>('leave');
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; }, [onClose]);
    const config = useMemo<LiveConfig | null>(() => authorization ? {
        apiUrl: API_URL.replace(/\/$/, ''),
        authorization,
        protocolVersion: 1,
        handshakeId: createEphemeralUuid(),
        conversationId,
        voiceSessionId: createEphemeralUuid(),
        deviceSessionId: createEphemeralUuid(),
        locale: voiceLocale(),
        timezone: getDeviceTimeZone(),
        firstName: profile?.full_name?.trim().split(/\s+/)[0] || undefined,
        canSwitchToText: true,
        briefing: briefing?.trim() || undefined,
        wake,
    } : null, [authorization, conversationId, profile?.full_name, briefing, wake]);
    const injected = useMemo(() => config
        ? `(function(){window.__PING_CONFIG=${JSON.stringify(config).replace(/</g, '\\u003c')};window.dispatchEvent(new Event('ping-config'));try{window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({type:'native_ready',protocolVersion:1,handshakeId:window.__PING_CONFIG.handshakeId}))}catch{};true;})()`
        : '', [config]);
    const source = useMemo(() => ({ uri: `${API_URL.replace(/\/$/, '')}/agent/voice/live/client` }), []);

    useEffect(() => {
        if (!visible) return;
        closeReasonRef.current = 'leave';
        setError(null);
        setAuthorization(null);
        setMicrophoneReady(false);
        let active = true;

        void (async () => {
            try {
                let permission = await getRecordingPermissionsAsync();
                if (!permission.granted && permission.canAskAgain) {
                    permission = await requestRecordingPermissionsAsync();
                }
                if (!active) return;
                setMicrophoneCanAskAgain(permission.canAskAgain);
                if (!permission.granted) {
                    setError(permission.canAskAgain
                        ? 'Vorian necesita permiso para usar el micrófono.'
                        : 'El micrófono está bloqueado para Vorian. Habilítalo en la configuración del teléfono.');
                    return;
                }

                setMicrophoneReady(true);
                const headers = await getAuthHeaders();
                if (active) setAuthorization(headers.Authorization || null);
            } catch {
                if (active) setError('No se pudo preparar el micrófono para la conversación de voz.');
            }
        })();
        return () => { active = false; setAuthorization(null); setMicrophoneReady(false); };
    }, [visible, sessionKey]);

    const injectConfig = useCallback(() => {
        if (injected) webViewRef.current?.injectJavaScript(injected);
    }, [injected]);
    const retry = useCallback(() => {
        if (!microphoneCanAskAgain) {
            void Linking.openSettings();
            return;
        }
        setError(null);
        setSessionKey((value) => value + 1);
    }, [microphoneCanAskAgain]);
    const scheduleClose = useCallback(() => {
        if (closeTimerRef.current) return;
        closeTimerRef.current = setTimeout(() => {
            closeTimerRef.current = null;
            onClose(closeReasonRef.current);
        }, 400);
    }, [onClose]);
    const endWith = useCallback((reason: LiveVoiceCloseReason) => {
        closeReasonRef.current = reason;
        if (!webViewRef.current) {
            onClose(reason);
            return;
        }
        scheduleClose();
        try {
            webViewRef.current.injectJavaScript("document.getElementById('stop')?.click();true;");
        } catch {
            onClose(reason);
        }
    }, [onClose, scheduleClose]);
    const requestClose = useCallback(() => {
        if (wake) briefingAttended();
        endWith('leave');
    }, [endWith, wake]);
    const openPending = useCallback((item?: any) => {
        onOpenPending?.(item);
        endWith('pending');
    }, [endWith, onOpenPending]);
    const androidWebViewProps = useMemo(() => Platform.OS === 'android'
        ? ({
            onPermissionRequest: (request: any) => {
                const requestedResources = request.resources.filter((resource: string) => resource === 'AUDIO_CAPTURE');
                if (requestedResources.length > 0) request.grant(requestedResources);
                else request.deny();
            },
        } as any)
        : {}, []);
    const handleMessage = useCallback((event: WebViewMessageEvent) => {
        try {
            const message = JSON.parse(event.nativeEvent.data) as LiveVoiceWebViewMessage;
            if (message.type === 'write') closeReasonRef.current = 'write';
            if (message.type === 'farewell') closeReasonRef.current = 'farewell';
            if (message.type === 'closed') scheduleClose();
            if (message.type === 'config_requested' || message.type === 'webview_ready') injectConfig();
            // The alarm rings until Vorian is ready to talk.
            if (message.type === 'stage' && message.stage === 'session_connected') dismissBriefingAlarm();
            if (message.type === 'snooze') insistBriefing();
            if (message.type === 'wake_answered') briefingAttended();
            if (message.type === 'retry') retry();
            if (message.type === 'error') setError('No se pudo iniciar la conversación de voz.');
            if (message.type === 'm8_diagnostic_error') {
                // The step and its code are already in the voice log.
                setError('No se pudo iniciar la conversación. Revisa tu conexión e inténtalo de nuevo.');
            }
        } catch { /* WebView telemetry is handled by the voice client. */ }
    }, [injectConfig, retry, scheduleClose]);

    useEffect(() => () => {
        if (closeTimerRef.current) {
            clearTimeout(closeTimerRef.current);
            closeTimerRef.current = null;
        }
    }, []);

    // An error nobody is looking at does not keep the phone lit for hours.
    useEffect(() => {
        if (!visible || !error) return;
        const unattended = setTimeout(() => onCloseRef.current('leave'), UNATTENDED_ERROR_MS);
        return () => clearTimeout(unattended);
    }, [visible, error]);

    // The screen stays on while talking: if it turned off, Android would pause
    // the voice page and the conversation would drop.
    useEffect(() => {
        if (!visible) return;
        setMicBusy('live-voice', true);
        void activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => undefined);
        return () => {
            setMicBusy('live-voice', false);
            void deactivateKeepAwake(KEEP_AWAKE_TAG).catch(() => undefined);
        };
    }, [visible]);

    // Android's back button ends the conversation like the back arrow does.
    useEffect(() => {
        if (!visible) return;
        const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
            requestClose();
            return true;
        });
        return () => subscription.remove();
    }, [requestClose, visible]);

    if (!visible) return null;
    // Drawn over the screen instead of in a separate window, so Android's own buttons keep the app's look.
    return <Reanimated.View entering={instant ? undefined : FadeIn.duration(180)} style={styles.overlay}>
        <GlassBackdrop night>
            <View style={[styles.topbar, { paddingTop: insets.top + space.sm }]}>
                <TouchableOpacity onPress={requestClose} style={styles.backBtn} accessibilityRole="button" accessibilityLabel="Cerrar Vorian Voz" hitSlop={8}>
                    <Ionicons name="chevron-back" size={26} color={colors.text} />
                </TouchableOpacity>
                <Text style={styles.title}>Vorian</Text>
            </View>
            {error ? <View style={styles.error}>
                <View style={styles.errorIcon}>
                    <Ionicons name="mic-off-outline" size={28} color={colors.danger} />
                </View>
                <Text style={styles.errorText}>{error}</Text>
                <TouchableOpacity onPress={retry} style={styles.retryBtn} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Reintentar Vorian Voz">
                    <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                    <Text style={styles.retry}>{microphoneCanAskAgain ? 'Reintentar' : 'Abrir configuración'}</Text>
                </TouchableOpacity>
            </View> : microphoneReady && config ? <WebView
                key={sessionKey}
                ref={webViewRef}
                source={source}
                injectedJavaScriptBeforeContentLoaded={SEE_THROUGH_PAGE + injected}
                onLoadEnd={injectConfig}
                onMessage={handleMessage}
                onError={() => setError('No se pudo cargar la interfaz de voz.')}
                onHttpError={() => setError('El servidor de voz no está disponible.')}
                {...androidWebViewProps}
                {...(Platform.OS === 'ios' ? { mediaCapturePermissionGrantType: 'grant' } : {})}
                javaScriptEnabled
                mediaPlaybackRequiresUserAction={false}
                allowsInlineMediaPlayback
                originWhitelist={buildCallPageOriginWhitelist(API_URL)}
                onShouldStartLoadWithRequest={(request) => isCallPageUrl(API_URL, request.url)}
                style={styles.webview}
            /> : <ActivityIndicator style={styles.loading} color={colors.accentBright} />}
            {!error && !!important?.length && (
                <View style={[styles.important, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
                    <CommitmentCards night items={important} userId={user?.id} onOpen={openPending} onSeeAll={() => openPending()} />
                </View>
            )}
        </GlassBackdrop>
    </Reanimated.View>;
}

const styles = StyleSheet.create({
    // Above the chat's header too, which sits raised on Android.
    overlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, zIndex: 20, elevation: 20 },
    topbar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.xs,
        paddingHorizontal: space.md,
        paddingBottom: space.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.glassBorder,
    },
    title: { flex: 1, fontFamily: fonts.semibold, fontSize: 17, color: colors.text },
    backBtn: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
    // Transparent, so the page never flashes a different color while it loads.
    webview: { backgroundColor: 'transparent' },
    loading: { flex: 1 },
    important: { paddingHorizontal: space.lg, paddingTop: space.sm },
    error: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.xxl },
    errorIcon: {
        width: 64,
        height: 64,
        borderRadius: radius.lg,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.dangerTint,
        marginBottom: space.lg,
    },
    errorText: { ...type.body, textAlign: 'center' },
    retryBtn: {
        marginTop: space.xl,
        height: 48,
        paddingHorizontal: space.xxl,
        borderRadius: radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    retry: { fontFamily: fonts.semibold, fontSize: 15, color: colors.onAccent },
});
