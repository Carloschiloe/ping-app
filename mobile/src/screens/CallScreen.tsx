import React, { useEffect, useRef, useState } from 'react';
import { setMicBusy } from '../utils/micBusy';
import {
    StyleSheet, View, Text, TouchableOpacity,
    ActivityIndicator, Alert, BackHandler, Platform,
} from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { CachedImage } from '../design/CachedImage';
import { GlassBackdrop } from '../design/Glass';
import { avatarGradient } from '../design/ScreenHeader';
import { groupInitialsOf, initialsOf } from '../utils/initials';
import { night as colors, nightGradients, radius, space } from '../design/tokens';
import { fonts } from '../design/typography';
import * as Haptics from 'expo-haptics';
// SDK 57 hotfix: expo-av retirado de Expo Go -- sólo se usaba aquí para el
// permiso de micrófono, migrado a expo-audio.
import { requestRecordingPermissionsAsync, setAudioModeAsync } from 'expo-audio';
import { Camera } from 'expo-camera';
import { apiClient, ApiError, API_URL } from '../api/client';
import { releaseChannel, takeChannel } from '../lib/realtimeChannels';
import { setActiveCall } from '../utils/activeCall';
import { handsFreeCallOpened } from '../utils/handsFreeCall';
import {
    buildCallPageUrl,
    buildCallPageOriginWhitelist,
    isCallPageUrl,
    getAllowedCallPermissionResources,
    parseCallBridgeMessage,
    parseCallPageEvent,
    parseCallPeople,
    hangupEndsMyCall,
    parseMeetingBridgeMessage,
} from '../utils/callBridge';
import { publicPingSurface } from '../api/agentSurfaceAdapter';
import { reportAppError } from '../utils/appTelemetry';
import { useMeetingRecording } from '../hooks/useMeetingRecording';
import { useStayAwake } from '../hooks/useStayAwake';
import { holdCall } from '../utils/callInBackground';

// Switching between earpiece and speaker is done through the phone's audio
// settings, which the app can only change on Android.
const canSwitchSpeaker = Platform.OS === 'android';

// How long the caller waits before being told that nobody answers.
const NO_ANSWER_MS = 50_000;

function applyAudioRoute(earpiece: boolean): Promise<void> {
    return setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: true,
        shouldRouteThroughEarpiece: earpiece,
    }).catch(() => undefined);
}

const CallScreen = ({ route, navigation }: any) => {
    // A call has the microphone; listening for "Hola Vorian" waits.
    useEffect(() => { setMicBusy('call', true); return () => setMicBusy('call', false); }, []);
    // The phone never locks by itself in a call: locked, Android cuts the microphone.
    useStayAwake('vorian-call');
    const { conversationId, isIncoming = false } = route.params;
    // Asked for by voice while driving: nobody holds the phone to the ear.
    const handsFree = !!route.params.handsFree;
    const unanswered = useRef(false);
    useEffect(() => {
        if (!handsFree) return;
        const over = handsFreeCallOpened();
        return () => over(unanswered.current ? 'no_answer' : 'done');
    }, [handsFree]);
    const requestedCallType = route.params.type || route.params.callType;
    const isVideo = requestedCallType
        ? requestedCallType === 'video'
        : (route.params.isVideo ?? true);
    const remoteUser = route.params.remoteUser || route.params.otherUser;
    // The server confirms whether it is a group when the call starts.
    const [isGroup, setIsGroup] = useState<boolean>(!!route.params.isGroup);
    const isGroupRef = useRef(isGroup);
    const [groupName, setGroupName] = useState<string | null>(route.params.groupName || null);
    const [othersInCall, setOthersInCall] = useState(0);
    const othersInCallRef = useRef(0);
    const peopleRef = useRef<Record<string, string>>({});
    const [loading, setLoading] = useState(true);
    const [callUrl, setCallUrl] = useState<string | null>(null);
    const [isMuted, setIsMuted] = useState(false);
    const [isVideoOff, setIsVideoOff] = useState(!isVideo);
    // A voice call can turn the camera on later, on either side.
    const cameraAllowed = useRef(isVideo);
    const [cameraBusy, setCameraBusy] = useState(false);
    const [othersOnCamera, setOthersOnCamera] = useState(0);
    const [connectionLabel, setConnectionLabel] = useState('Conectando...');
    // Told to the caller while nobody is on the other side.
    const [callProblem, setCallProblem] = useState<string | null>(null);
    const everConnected = useRef(false);
    // The waiting tone the caller hears until somebody answers.
    const [ringing, setRinging] = useState(false);
    const accepted = useRef(false);
    // Voice calls start on the earpiece, like a normal phone call; video
    // calls start on the speaker. The person can switch at any time.
    const [isSpeaker, setIsSpeaker] = useState(isVideo || handsFree);
    const [audioRouteTick, setAudioRouteTick] = useState(0);
    const webviewRef = useRef<any>(null);
    const channelRef = useRef<any>(null);
    const isHangingUp = useRef(false);
    const onScreen = useRef(true);
    const callErrorShown = useRef(false);
    const inject = React.useCallback((js: string) => { webviewRef.current?.injectJavaScript(js); }, []);
    const meeting = useMeetingRecording({
        conversationId,
        remoteName: remoteUser?.full_name || remoteUser?.email?.split('@')[0] || 'la otra persona',
        inject,
        isGroup,
        openAssistant: () => navigation.navigate('Main', { screen: 'Chats', params: { screen: 'PingAI', params: { surface: publicPingSurface() } } }),
    });
    const meetingRef = useRef(meeting);
    meetingRef.current = meeting;

    // Closes this call, also when another one is ringing on top of it
    // («goBack» would close the one on top and leave this one behind).
    const routeKey = route.key;
    const close = React.useCallback(() => {
        if (navigation.isFocused()) { navigation.goBack(); return; }
        navigation.dispatch((state: any) => {
            const routes = state.routes.filter((r: any) => r.key !== routeKey);
            return CommonActions.reset({ ...state, routes, index: routes.length - 1 });
        });
    }, [navigation, routeKey]);

    const setupCallChannel = React.useCallback(() => {
        // Subscribe to Supabase Realtime for this call channel
        const channel = takeChannel(`call:${conversationId}`, {
            config: { broadcast: { self: false } },
        });

        channel
            .on('broadcast', { event: 'accepted' }, () => {
                accepted.current = true;
                setRinging(false);
                if (othersInCallRef.current > 0) return;
                setCallProblem(null);
                setConnectionLabel('Llamada aceptada · conectando audio...');
            })
            .on('broadcast', { event: 'hangup' }, async () => {
                // Other party hung up
                if (!isHangingUp.current && hangupEndsMyCall(isGroupRef.current, othersInCallRef.current)) {
                    isHangingUp.current = true;
                    // A recording in progress is uploaded before leaving.
                    await meetingRef.current.finishBeforeLeaving();
                    webviewRef.current?.injectJavaScript(`window.leaveCall && window.leaveCall(); true;`);
                    close();
                }
            });
        meetingRef.current.attach(channel);
        channel.subscribe();

        channelRef.current = channel;
    }, [close, conversationId]);

    const ensurePermissions = React.useCallback(async () => {
        const microphone = await requestRecordingPermissionsAsync();
        if (!microphone.granted) {
            throw new Error('Debes permitir el micrófono para realizar llamadas.');
        }

        if (isVideo) {
            const camera = await Camera.requestCameraPermissionsAsync();
            if (!camera.granted) {
                throw new Error('Debes permitir la cámara para realizar videollamadas.');
            }
        }
    }, [isVideo]);

    const fetchToken = React.useCallback(async () => {
        try {
            await ensurePermissions();
            if (!onScreen.current || isHangingUp.current) return;
            const { token, appId, uid, isGroup: group, groupName: name, people } = await apiClient.get(`/agora/token/${conversationId}`);
            // I hung up while it was connecting: nobody must be called.
            if (!onScreen.current || isHangingUp.current) return;
            if (group) {
                isGroupRef.current = true;
                setIsGroup(true);
                if (name) setGroupName(name);
                peopleRef.current = people || {};
            }
            const url = buildCallPageUrl(API_URL, {
                appId,
                token,
                channel: conversationId,
                video: isVideo,
                uid,
            });
            setCallUrl(url);

            // Notify the other user(s) via push + realtime ONLY IF we are the ones starting the call
            if (!isIncoming) {
                try {
                    const notice = await apiClient.post(`/agora/call/notify`, {
                        conversationId,
                        callType: isVideo ? 'video' : 'voice'
                    });
                    // No phone to notify: it only rings where Vorian is open.
                    if (notice?.notified === 0 && !accepted.current && !everConnected.current) {
                        setCallProblem(isGroupRef.current
                            ? 'Sus teléfonos no están recibiendo avisos. Solo sonará a quien tenga Vorian abierta.'
                            : 'Su teléfono no está recibiendo avisos. Solo le sonará si tiene Vorian abierta.');
                    }
                } catch (notifyErr) {
                    const status = notifyErr instanceof ApiError ? notifyErr.status : null;
                    console.warn('[notifyCall] failed', { status });
                    if (!onScreen.current || isHangingUp.current) return;
                    if (status === 402 || status === 403) {
                        // 402 already shows the plan card.
                        if (status === 403) Alert.alert('No se puede llamar', 'En este chat no se pueden hacer llamadas.');
                        isHangingUp.current = true;
                        close();
                        return;
                    }
                    setCallProblem('No pudimos avisar de tu llamada. Cuelga e inténtalo de nuevo.');
                }
            }
        } catch (error: any) {
            if (!onScreen.current || isHangingUp.current) return;
            const permission = /permitir/.test(error?.message || '');
            Alert.alert('No se pudo iniciar la llamada', permission ? error.message : 'Revisa tu conexión e inténtalo de nuevo.');
            close();
        } finally {
            setLoading(false);
        }
    }, [conversationId, ensurePermissions, isIncoming, isVideo, close]);

    useEffect(() => {
        onScreen.current = true;
        fetchToken();
        setupCallChannel();

        return () => {
            onScreen.current = false;
            // Cleanup Realtime channel on unmount
            if (channelRef.current) {
                releaseChannel(channelRef.current);
            }
        };
    }, [fetchToken, setupCallChannel]);

    useEffect(() => {
        if (isIncoming || loading) return;
        const timer = setTimeout(() => {
            if (everConnected.current) return;
            setRinging(false);
            setCallProblem('No contesta. Puedes colgar y escribirle.');
            // Driving: it hangs up by itself instead of asking for a touch.
            if (handsFree) { unanswered.current = true; void latest.current.hangup(); }
        }, NO_ANSWER_MS);
        return () => clearTimeout(timer);
    }, [handsFree, isIncoming, loading]);

    // The tone sounds inside the call page, so it comes out where the voice will.
    useEffect(() => { inject(`window.setRinging && window.setRinging(${ringing}); true;`); }, [inject, ringing]);

    // Speaker or earpiece is moved by the call page itself, which keeps the
    // phone in call mode: that is what removes the echo. What follows is only
    // for phones where the page says it could not.
    //
    // The call audio plays inside a web view, and Android sends it to the
    // speaker unless told otherwise. Apply the chosen route, again once the
    // call connects (joining the call can reset it), and restore the normal
    // route when the call screen closes.
    //
    // When the other person's voice starts, the web view takes the phone's
    // audio and sends it to the speaker; asking for the earpiece once more is
    // then ignored. Going to the speaker and back to the earpiece (what the
    // person had to do by hand) does take, so that is done here, right when
    // the call connects and again a moment later.
    const isSpeakerRef = useRef(isSpeaker);
    const speakerTouched = useRef(false);
    // A video call, or one through the car, already starts where it should
    // (headphones or car first, then the speaker): nothing to move.
    const startsRight = isVideo || handsFree;
    const moveSound = React.useCallback(() => {
        if (!canSwitchSpeaker || (startsRight && !speakerTouched.current)) return;
        const route = isSpeakerRef.current ? 'speaker' : 'earpiece';
        inject(`window.setAudioRoute ? window.setAudioRoute('${route}') : window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'call-route', route: '${route}', ok: false })); true;`);
    }, [inject, startsRight]);
    useEffect(() => {
        isSpeakerRef.current = isSpeaker;
        moveSound();
    }, [isSpeaker, moveSound]);
    useEffect(() => { if (audioRouteTick > 0) moveSound(); }, [audioRouteTick, moveSound]);
    const movedFromApp = useRef(false);
    const moveSoundFromApp = () => {
        movedFromApp.current = true;
        if (isSpeakerRef.current) void applyAudioRoute(false);
        else void applyAudioRoute(false).then(() => applyAudioRoute(true));
    };

    useEffect(() => () => {
        if (!movedFromApp.current) return;
        void setAudioModeAsync({
            playsInSilentMode: true,
            allowsRecording: false,
            shouldRouteThroughEarpiece: false,
        }).catch(() => undefined);
    }, []);

    const toggleMute = () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const newState = !isMuted;
        setIsMuted(newState);
        webviewRef.current?.injectJavaScript(`window.toggleMute(${newState}); true;`);
    };

    const toggleVideo = async () => {
        if (cameraBusy) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const on = isVideoOff;
        if (on && !cameraAllowed.current) {
            const camera = await Camera.requestCameraPermissionsAsync().catch(() => null);
            if (!camera?.granted) {
                Alert.alert('Falta el permiso de la cámara', 'Para mostrar tu cámara, permítela en los ajustes del teléfono.');
                return;
            }
            cameraAllowed.current = true;
        }
        // The page answers with what really happened ('call-camera').
        setCameraBusy(true);
        setTimeout(() => setCameraBusy(false), 8000);
        inject(`window.setCamera && window.setCamera(${on}); true;`);
        // To be seen, the phone is held away from the ear.
        if (on && !isSpeaker) { speakerTouched.current = true; setIsSpeaker(true); }
    };

    const toggleSpeaker = () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        speakerTouched.current = true;
        setIsSpeaker((prev: boolean) => !prev);
    };

    const switchCamera = () => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        webviewRef.current?.injectJavaScript(
            `window.switchCamera && window.switchCamera(); true;`
        );
    };

    const leave = async () => {
        if (isHangingUp.current) return;
        isHangingUp.current = true;
        setRinging(false);

        // Signal to the other party via Supabase Realtime
        if (channelRef.current && hangupEndsMyCall(isGroupRef.current, othersInCallRef.current)) {
            try {
                await channelRef.current.send({
                    type: 'broadcast',
                    event: 'hangup',
                    payload: {},
                });
            } catch (err: any) {
                console.error('[CallScreen] Hangup broadcast error:', err);
            }
        }

        // A recording in progress is uploaded before leaving.
        await meeting.finishBeforeLeaving();
        webviewRef.current?.injectJavaScript(`window.leaveCall && window.leaveCall(); true;`);
    };

    const hangup = async () => {
        if (isHangingUp.current) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        await leave();
        close();
    };

    // The phone's back button hangs up, like the red button: before, it closed
    // the screen without telling the other person or keeping the recording.
    const latest = useRef({ leave, hangup });
    latest.current = { leave, hangup };
    useEffect(() => {
        const back = BackHandler.addEventListener('hardwareBackPress', () => {
            void latest.current.hangup();
            return true;
        });
        const release = setActiveCall(() => latest.current.leave());
        return () => { back.remove(); release(); };
    }, []);

    // Locked with the button, or in another app, the call goes on. The page
    // only has an address once the microphone was allowed.
    const holding = !!callUrl;
    useEffect(() => (holding ? holdCall(() => { void latest.current.hangup(); }) : undefined), [holding]);

    if (loading || !callUrl) {
        return (
            <GlassBackdrop night>
            <View style={styles.center}>
                <ActivityIndicator size="large" color={colors.accentBright} />
                <Text style={styles.loadingText}>Conectando...</Text>
                <View style={[styles.hangupCol, styles.loadingHangup]}>
                    <TouchableOpacity style={[styles.controlBtn, styles.hangupBtn]} onPress={hangup} accessibilityLabel="Colgar">
                        <Ionicons name="call" size={28} color={colors.text} style={{ transform: [{ rotate: '135deg' }] }} />
                    </TouchableOpacity>
                    <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>Colgar</Text>
                </View>
            </View>
            </GlassBackdrop>
        );
    }

    const displayName = isGroup ? (groupName || 'Grupo') : remoteUser?.full_name || remoteUser?.email?.split('@')[0] || 'Vorian';

    return (
        <View style={styles.container}>
            {/* The web view shares the space with its neighbours, whatever its own
                style says: only a frame around it makes it fill the screen. */}
            <View style={StyleSheet.absoluteFill}>
            <WebView
                ref={webviewRef}
                source={{ uri: callUrl }}
                style={StyleSheet.absoluteFill}
                mediaPlaybackRequiresUserAction={false}
                allowsInlineMediaPlayback
                javaScriptEnabled
                domStorageEnabled
                allowsFullscreenVideo
                onPermissionRequest={(request: any) => {
                    const allowedResources = getAllowedCallPermissionResources(cameraAllowed.current);
                    const requestedResources = request.resources.filter((resource: string) =>
                        allowedResources.includes(resource)
                    );

                    if (requestedResources.length > 0) {
                        request.grant(requestedResources);
                    } else {
                        request.deny();
                    }
                }}
                onError={(e: any) => {
                    console.error('[CallScreen] WebView load failed', {
                        code: e.nativeEvent.code,
                        domain: e.nativeEvent.domain,
                    });
                    if (!callErrorShown.current) {
                        callErrorShown.current = true;
                        Alert.alert(
                            'No se pudo conectar',
                            'La llamada no pudo cargar. Vuelve al chat e inténtalo nuevamente.'
                        );
                    }
                }}
                onHttpError={(e: any) => {
                    console.error('[CallScreen] Call page HTTP error', {
                        statusCode: e.nativeEvent.statusCode,
                    });
                    if (!callErrorShown.current) {
                        callErrorShown.current = true;
                        Alert.alert(
                            'No se pudo conectar',
                            'El servicio de llamadas no respondió correctamente.'
                        );
                    }
                }}
                onMessage={(event: any) => {
                    if (event.nativeEvent.data === 'hangup') {
                        hangup();
                        return;
                    }
                    const meetingMessage = parseMeetingBridgeMessage(event.nativeEvent.data);
                    if (meetingMessage) {
                        meeting.onBridgeMessage(meetingMessage);
                        return;
                    }
                    const page = parseCallPageEvent(event.nativeEvent.data);
                    if (page) {
                        if (page.type === 'call-videos') setOthersOnCamera(page.count);
                        else if (page.type === 'call-route') { if (!page.ok) moveSoundFromApp(); }
                        else if (page.type === 'call-camera') {
                            setCameraBusy(false);
                            setIsVideoOff(!page.on);
                            if (!page.ok) Alert.alert('No se pudo abrir la cámara', 'La llamada sigue solo con voz. Puede que otra app la esté usando.');
                        } else reportAppError(new Error(`Sonido de la llamada: ${page.problem}`), 'Llamada');
                        return;
                    }
                    const others = parseCallPeople(event.nativeEvent.data);
                    if (others !== null) {
                        othersInCallRef.current = others;
                        if (others > 0) { everConnected.current = true; setRinging(false); setCallProblem(null); }
                        setOthersInCall(others);
                        return;
                    }
                    const message = parseCallBridgeMessage(event.nativeEvent.data);
                    if (!message) return;
                    // The page is up: it can be told who is who.
                    if (message.status === 'joining' && isGroupRef.current) {
                        inject(`window.setCallPeople && window.setCallPeople(${JSON.stringify(peopleRef.current)}); true;`);
                    }
                    if (message.status === 'joining') {
                        moveSound();
                        setConnectionLabel('Conectando...');
                    } else if (message.status === 'waiting') {
                        setConnectionLabel(isIncoming
                            ? 'Conectando con la otra persona...'
                            : 'Esperando respuesta...');
                        if (!isIncoming && !accepted.current && !everConnected.current) setRinging(true);
                    } else if (message.status === 'accepted') {
                        setRinging(false);
                        setConnectionLabel('Llamada aceptada · conectando audio...');
                    } else if (message.status === 'connected') {
                        setRinging(false);
                        setConnectionLabel('Conectada');
                        everConnected.current = true;
                        setCallProblem(null);
                        setAudioRouteTick((n) => n + 1);
                    } else if (message.status === 'error') {
                        setConnectionLabel('No se pudo conectar');
                    }
                }}
                originWhitelist={buildCallPageOriginWhitelist(API_URL)}
                onShouldStartLoadWithRequest={(request) => isCallPageUrl(API_URL, request.url)}
            />
            </View>
            {/* With several people the frames already leave the buttons clear. */}
            {othersInCall <= 1 && <LinearGradient pointerEvents="none" colors={nightGradients.callShade} style={styles.shade} />}

            {/* Controls overlay */}
            <SafeAreaView style={styles.overlay} pointerEvents="box-none">
                {/* Top bar */}
                <View style={styles.header} pointerEvents="box-none">
                    {meeting.state === 'recording' || meeting.state === 'saving' ? (
                        <View style={[styles.encryptedHeader, styles.recordingHeader]}>
                            <View style={styles.recordingDot} />
                            <Text style={styles.encryptedText}>
                                {meeting.state === 'saving' ? 'Guardando la grabación…' : 'Grabando para resumir'}
                            </Text>
                        </View>
                    ) : (
                        <View style={styles.encryptedHeader}>
                            <Ionicons name="lock-closed" size={11} color={colors.textSoft} />
                            <Text style={styles.encryptedText}>Conexión segura</Text>
                        </View>
                    )}
                </View>

                {/* Nobody's picture to show: who it is with. */}
                {othersOnCamera === 0 && othersInCall <= 1 && (isVideoOff || othersInCall === 1) && (
                    <View style={styles.face} pointerEvents="none">
                        <LinearGradient colors={avatarGradient(displayName)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
                            {!isGroup && remoteUser?.avatar_url
                                ? <CachedImage uri={remoteUser.avatar_url} style={styles.avatarImage} />
                                : <Text style={styles.initials}>{isGroup ? groupInitialsOf(displayName) : initialsOf(displayName)}</Text>}
                        </LinearGradient>
                    </View>
                )}

                {/* Bottom controls */}
                <View style={styles.footer}>
                    <Text style={styles.callerName} numberOfLines={1}>{displayName}</Text>
                    <Text style={styles.connectionLabel}>
                        {othersInCall > 1 ? `${othersInCall + 1} personas en la llamada` : callProblem ?? connectionLabel}
                    </Text>

                    <View style={styles.controlsRow}>
                        <View style={styles.controlCol}>
                            <TouchableOpacity
                                style={[styles.controlBtn, isMuted && styles.controlBtnActive]}
                                onPress={toggleMute}
                                accessibilityRole="button"
                                accessibilityLabel={isMuted ? 'Activar el micrófono' : 'Silenciar el micrófono'}
                            >
                                <Ionicons name={isMuted ? 'mic-off' : 'mic'} size={24} color={colors.text} />
                            </TouchableOpacity>
                            <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>{isMuted ? 'Silenciado' : 'Micrófono'}</Text>
                        </View>

                        {canSwitchSpeaker && (
                            <View style={styles.controlCol}>
                                <TouchableOpacity
                                    style={[styles.controlBtn, isSpeaker && styles.controlBtnActive]}
                                    onPress={toggleSpeaker}
                                    accessibilityRole="button"
                                    accessibilityLabel="Altavoz"
                                    accessibilityState={{ selected: isSpeaker }}
                                >
                                    <Ionicons name="volume-high" size={24} color={colors.text} />
                                </TouchableOpacity>
                                <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>Altavoz</Text>
                            </View>
                        )}

                        <View style={styles.controlCol}>
                            <TouchableOpacity
                                style={[styles.controlBtn, isVideo && isVideoOff && styles.controlBtnActive, cameraBusy && styles.controlBtnDisabled]}
                                onPress={() => { void toggleVideo(); }}
                                disabled={cameraBusy}
                                accessibilityRole="button"
                                accessibilityLabel={isVideoOff ? 'Encender la cámara' : 'Apagar la cámara'}
                            >
                                <Ionicons name={isVideoOff ? 'videocam-off' : 'videocam'} size={24} color={colors.text} />
                            </TouchableOpacity>
                            <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>{isVideo && isVideoOff ? 'Apagada' : 'Cámara'}</Text>
                        </View>

                        {(isVideo || !isVideoOff) && (
                            <View style={styles.controlCol}>
                                <TouchableOpacity
                                    style={[styles.controlBtn, isVideoOff && styles.controlBtnDisabled]}
                                    onPress={switchCamera}
                                    disabled={isVideoOff}
                                    accessibilityRole="button"
                                    accessibilityLabel="Cambiar de cámara"
                                >
                                    <Ionicons name="camera-reverse" size={25} color={colors.text} />
                                </TouchableOpacity>
                                <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>Voltear</Text>
                            </View>
                        )}

                        {meeting.state !== 'off' && (
                            <View style={styles.controlCol}>
                                <TouchableOpacity
                                    style={[
                                        styles.controlBtn,
                                        meeting.state === 'recording' && styles.controlBtnRecording,
                                        (meeting.state === 'waiting' || meeting.state === 'asking' || meeting.state === 'saving') && styles.controlBtnDisabled,
                                    ]}
                                    onPress={meeting.press}
                                    disabled={meeting.state === 'waiting' || meeting.state === 'asking' || meeting.state === 'saving'}
                                    accessibilityLabel={meeting.state === 'recording' ? 'Terminar la grabación' : 'Grabar y resumir la llamada'}
                                >
                                    {meeting.state === 'waiting' || meeting.state === 'saving'
                                        ? <ActivityIndicator size="small" color={colors.text} />
                                        : <Ionicons name={meeting.state === 'recording' ? 'stop' : 'sparkles'} size={22} color={colors.text} />}
                                </TouchableOpacity>
                                <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>
                                    {meeting.state === 'recording' ? 'Grabando' : meeting.state === 'waiting' ? 'Esperando' : meeting.state === 'saving' ? 'Guardando' : 'Resumir'}
                                </Text>
                            </View>
                        )}
                    </View>

                    <View style={styles.hangupCol}>
                        <TouchableOpacity style={[styles.controlBtn, styles.hangupBtn]} onPress={hangup} accessibilityRole="button" accessibilityLabel="Colgar">
                            <Ionicons name="call" size={28} color={colors.text} style={{ transform: [{ rotate: '135deg' }] }} />
                        </TouchableOpacity>
                        <Text style={styles.controlLabel} numberOfLines={1} maxFontSizeMultiplier={1.15}>Colgar</Text>
                    </View>
                </View>
            </SafeAreaView>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.ink },
    center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
    loadingText: { marginTop: space.lg, fontFamily: fonts.semibold, fontSize: 16, color: colors.textSoft },
    overlay: { flex: 1, justifyContent: 'space-between' },
    header: { paddingTop: space.md, paddingHorizontal: space.xl, alignItems: 'center' },
    encryptedHeader: {
        flexDirection: 'row', alignItems: 'center', gap: 5,
        backgroundColor: colors.scrim, paddingHorizontal: space.md, paddingVertical: 5,
        borderRadius: radius.full,
        borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
    },
    encryptedText: {
        fontFamily: fonts.bold, color: colors.textSoft, fontSize: 10,
        letterSpacing: 0.5, textTransform: 'uppercase',
    },
    shade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 380 },
    face: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    avatar: { width: 132, height: 132, borderRadius: 66, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    avatarImage: { width: '100%', height: '100%' },
    initials: { fontFamily: fonts.bold, fontSize: 44, color: colors.onAccent },
    footer: { paddingBottom: space.xl, paddingHorizontal: space.md, alignItems: 'center', gap: space.lg },
    callerName: {
        fontFamily: fonts.bold, color: colors.text, fontSize: 22,
        textShadowColor: colors.scrim, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4,
    },
    connectionLabel: {
        fontFamily: fonts.semibold,
        color: colors.textSoft,
        fontSize: 13,
        marginTop: -10,
        paddingHorizontal: space.lg,
        textAlign: 'center',
    },
    // Every button gets the same share of the width: five fit on any phone.
    controlsRow: { flexDirection: 'row', alignSelf: 'stretch', justifyContent: 'center' },
    controlCol: { flexGrow: 1, flexShrink: 1, flexBasis: 0, maxWidth: 96, alignItems: 'center', gap: 6 },
    hangupCol: { alignItems: 'center', gap: 6 },
    loadingHangup: { marginTop: space.xxl },
    controlBtn: {
        width: 54, height: 54, borderRadius: 27,
        backgroundColor: colors.glassRaised,
        borderWidth: StyleSheet.hairlineWidth, borderColor: colors.glassBorder,
        alignItems: 'center', justifyContent: 'center',
    },
    controlBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    controlBtnDisabled: { opacity: 0.4 },
    controlBtnRecording: { backgroundColor: colors.dangerTint, borderColor: colors.danger },
    recordingHeader: { borderColor: colors.danger },
    recordingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.danger },
    hangupBtn: { width: 68, height: 68, borderRadius: 34, backgroundColor: colors.dangerFill, borderColor: colors.dangerFill },
    controlLabel: { fontFamily: fonts.semibold, color: colors.textSoft, fontSize: 11 },
});

export default CallScreen;
