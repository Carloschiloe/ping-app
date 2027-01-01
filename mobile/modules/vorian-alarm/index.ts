import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

type EventSubscription = { remove(): void };

// Vorian's own Android piece: the day's summary as an alarm clock, showing
// over the lock screen while it is said, and the "Hablar con Vorian" shortcut.
// Missing on builds before 1.0.5 and on iPhone; every call is then a no-op.

type VorianAlarmNative = {
    configureBriefing(enabled: boolean, hour: number, minute: number, days: number[], title: string, body: string): number | null;
    releaseLockScreen(): void;
    // App 1.0.10 and later: it rings until Vorian is about to talk, and insists if nobody answers.
    dismissBriefing?(): void;
    briefingRound?(): number;
    insistBriefing?(): boolean;
    briefingAttended?(): void;
    canUseFullScreen(): boolean;
    openFullScreenSettings(): void;
    setVoiceShortcut(): boolean;
    // Driving mode (app 1.0.6 and later).
    startDriving?(): boolean;
    stopDriving?(): void;
    isDriving?(): boolean;
    drivingSpeak?(text: string, id: string): void;
    drivingStopSpeaking?(): void;
    drivingPlay?(url: string, id: string): void;
    // App 1.0.7 and later.
    drivingPlayStream?(url: string, headers: Record<string, string>, body: string, keepAt: string | null, id: string): void;
    drivingRoute?(): DrivingRoute;
    drivingBeginDialog?(useCarMic: boolean): Promise<DrivingRoute>;
    drivingEndDialog?(): void;
    drivingStartTimer?(id: string, ms: number): void;
    drivingClearTimer?(id: string): void;
    addListener?(event: string, listener: (body: any) => void): EventSubscription;
};

/** bluetooth: a car (or headset) for calls, its speakers and microphone. bluetooth_music: car speakers only. */
export type DrivingRoute = 'bluetooth' | 'bluetooth_music' | 'phone';

const native = Platform.OS === 'android' ? requireOptionalNativeModule<VorianAlarmNative>('VorianAlarm') : null;

export const hasVorianAlarm = () => native != null;

export function configureBriefingAlarm(input: { enabled: boolean; hour: number; minute: number; days: number[]; title: string; body: string }): number | null {
    try {
        return native?.configureBriefing(input.enabled, input.hour, input.minute, input.days, input.title, input.body) ?? null;
    } catch {
        return null;
    }
}

export function dismissBriefingAlarm(): void {
    try { native?.dismissBriefing?.(); } catch { /* not ringing */ }
}

/** How many times the alarm has insisted today; null when this app cannot insist. */
export function briefingRound(): number | null {
    try { return native?.briefingRound?.() ?? null; } catch { return null; }
}

/** Nobody answered: it rings again ten minutes from now. */
export function insistBriefing(): void {
    try { native?.insistBriefing?.(); } catch { /* it was already set when it rang */ }
}

export function briefingAttended(): void {
    try { native?.briefingAttended?.(); } catch { /* nothing to cancel */ }
}

export function releaseLockScreen(): void {
    try { native?.releaseLockScreen(); } catch { /* nothing to release */ }
}

export function canUseFullScreenAlarm(): boolean {
    try { return native?.canUseFullScreen() ?? false; } catch { return false; }
}

export function openFullScreenAlarmSettings(): void {
    try { native?.openFullScreenSettings(); } catch { /* settings unavailable */ }
}

export function setVoiceShortcut(): void {
    try { native?.setVoiceShortcut(); } catch { /* launcher without shortcuts */ }
}

// --- Driving mode: Vorian talks and listens with the screen locked. ---

export const hasDrivingMode = () => typeof native?.startDriving === 'function';

export const drivingNative = {
    start(): boolean {
        try { return native?.startDriving?.() ?? false; } catch { return false; }
    },
    stop(): void {
        try { native?.stopDriving?.(); } catch { /* already stopped */ }
    },
    isRunning(): boolean {
        try { return native?.isDriving?.() ?? false; } catch { return false; }
    },
    speak(text: string, id: string): void {
        native?.drivingSpeak?.(text, id);
    },
    stopSpeaking(): void {
        try { native?.drivingStopSpeaking?.(); } catch { /* nothing playing */ }
    },
    play(url: string, id: string): void {
        native?.drivingPlay?.(url, id);
    },
    /** Whether this app can play Vorian's voice while it arrives. */
    canPlayStream(): boolean {
        return typeof native?.drivingPlayStream === 'function';
    },
    playStream(url: string, headers: Record<string, string>, body: string, keepAt: string | null, id: string): boolean {
        try { native?.drivingPlayStream?.(url, headers, body, keepAt, id); return true; } catch { return false; }
    },
    route(): DrivingRoute {
        try { return native?.drivingRoute?.() ?? 'phone'; } catch { return 'phone'; }
    },
    async beginDialog(useCarMic: boolean): Promise<DrivingRoute> {
        try { return (await native?.drivingBeginDialog?.(useCarMic)) ?? 'phone'; } catch { return 'phone'; }
    },
    endDialog(): void {
        try { native?.drivingEndDialog?.(); } catch { /* nothing held */ }
    },
    /** Whether this app has the clock that keeps running with the screen locked. */
    hasTimers(): boolean {
        return typeof native?.drivingStartTimer === 'function';
    },
    startTimer(id: string, ms: number): boolean {
        try { native?.drivingStartTimer?.(id, ms); return true; } catch { return false; }
    },
    clearTimer(id: string): void {
        try { native?.drivingClearTimer?.(id); } catch { /* already gone */ }
    },
    on(event: 'onDrivingSpeechDone' | 'onDrivingPlaybackDone' | 'onDrivingStopped' | 'onDrivingTimer', listener: (body: any) => void): () => void {
        const subscription = native?.addListener?.(event, listener);
        return () => subscription?.remove();
    },
};
