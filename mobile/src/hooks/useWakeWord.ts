import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { ExpoSpeechRecognitionModule } from 'expo-speech-recognition';
import { publicPingSurface } from '../api/agentSurfaceAdapter';
import { isMicBusy, onMicBusyChange } from '../utils/micBusy';
import { isWakePhrase, loadWakeWord, onWakeWordChange, WAKE_HINTS } from '../utils/wakeWord';

// While the app is open and on screen, and the person turned it on in
// Ajustes, the phone listens for "Hola Vorian" (on the phone itself when it
// can) and opens the live voice. It never listens with the app closed or in
// the background, and steps aside while the voice or a call uses the mic.

const RESTART_MS = 600;
const BACKOFF_MS = 4000;

export function useWakeWord(navigationRef: any) {
    useEffect(() => {
        if (Platform.OS !== 'android') return;
        let enabled = false;
        let listening = false;
        let disposed = false;
        let restartTimer: ReturnType<typeof setTimeout> | null = null;
        let openTimer: ReturnType<typeof setTimeout> | null = null;
        let settingChanged = false;
        let permissionCheck: object | null = null;
        let appActive = AppState.currentState === 'active';
        let failures = 0;
        // Listening on the phone itself needs the Spanish pack downloaded. When it
        // is missing the phone says so at once; then Google's online listening is used.
        let useOnDevice = true;
        let lastTriedOnDevice = false;

        const eligible = () => !disposed && enabled && appActive && !isMicBusy();

        const stop = () => {
            permissionCheck = null;
            if (openTimer !== null) { clearTimeout(openTimer); openTimer = null; }
            if (restartTimer !== null) { clearTimeout(restartTimer); restartTimer = null; }
            if (!listening) return;
            listening = false;
            try { ExpoSpeechRecognitionModule.abort(); } catch { /* already stopped */ }
        };

        const start = async () => {
            if (!eligible() || listening || openTimer !== null || restartTimer !== null || permissionCheck) return;
            // Backgrounding invalidates a pending check. Its late rejection must
            // not reset a recognizer that already restarted on resume.
            const request = {};
            permissionCheck = request;
            try {
                const permission = await ExpoSpeechRecognitionModule.getMicrophonePermissionsAsync();
                if (permissionCheck !== request || !permission.granted || !eligible() || listening || openTimer !== null) return;
                const onDevice = useOnDevice && (() => { try { return ExpoSpeechRecognitionModule.supportsOnDeviceRecognition(); } catch { return false; } })();
                lastTriedOnDevice = onDevice;
                listening = true;
                ExpoSpeechRecognitionModule.start({
                    lang: 'es-CL',
                    interimResults: true,
                    continuous: true,
                    requiresOnDeviceRecognition: onDevice,
                    addsPunctuation: false,
                    androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'free_form' },
                    contextualStrings: WAKE_HINTS,
                });
            } catch {
                if (permissionCheck !== request) return;
                listening = false;
                scheduleRestart(BACKOFF_MS);
            } finally {
                if (permissionCheck === request) permissionCheck = null;
            }
        };

        const scheduleRestart = (delay: number) => {
            if (restartTimer !== null || !eligible()) return;
            restartTimer = setTimeout(() => { restartTimer = null; void start(); }, delay);
        };

        const openVoice = () => {
            stop();
            // A moment for the recogniser to let go of the microphone before the voice takes it.
            openTimer = setTimeout(() => {
                openTimer = null;
                if (!eligible()) return;
                const nav = navigationRef?.current ?? navigationRef;
                try {
                    nav?.navigate('Main', { screen: 'Chats', params: { screen: 'PingAI', params: { surface: publicPingSurface(), startWith: 'voice', voiceAt: Date.now() } } });
                } catch { /* navigation not ready */ }
            }, 400);
        };

        const subscriptions = [
            ExpoSpeechRecognitionModule.addListener('result', (event: any) => {
                // Driving mode listens with the same recogniser; its answers are not "Hola Vorian".
                if (!listening) return;
                failures = 0;
                const heard = (event?.results ?? []).map((r: any) => r?.transcript ?? '').join(' ');
                if (isWakePhrase(heard)) openVoice();
            }),
            ExpoSpeechRecognitionModule.addListener('end', () => {
                if (!listening) return;
                listening = false;
                scheduleRestart(RESTART_MS);
            }),
            ExpoSpeechRecognitionModule.addListener('error', (event: any) => {
                if (!listening) return;
                listening = false;
                if (lastTriedOnDevice && isMissingLanguage(event)) {
                    useOnDevice = false;
                    scheduleRestart(RESTART_MS);
                    return;
                }
                failures += 1;
                // Repeated failures (no recogniser, no network) back off instead of looping.
                scheduleRestart(failures > 3 ? BACKOFF_MS * 4 : BACKOFF_MS);
            }),
        ];

        const refresh = () => { if (eligible()) void start(); else stop(); };

        const appStateSub = AppState.addEventListener('change', (state) => { appActive = state === 'active'; refresh(); });
        const offBusy = onMicBusyChange(() => refresh());
        const offSetting = onWakeWordChange((on) => { settingChanged = true; enabled = on; refresh(); });
        void loadWakeWord().then((on) => {
            if (disposed || settingChanged) return;
            enabled = on;
            refresh();
        });

        return () => {
            disposed = true;
            stop();
            subscriptions.forEach((s) => s.remove());
            appStateSub.remove();
            offBusy();
            offSetting();
        };
    }, [navigationRef]);
}

// The phone cannot listen in Spanish by itself (language pack not downloaded).
export function isMissingLanguage(event: any): boolean {
    const code = String(event?.error ?? '');
    return code === 'language-not-supported' || code === 'language-unavailable';
}
