import Constants from 'expo-constants';
import { configureBriefingAlarm } from '../../modules/vorian-alarm';

// The phone's own alarm for the day's summary, kept in step with Ajustes.

export type SummaryPrefs = {
    enabled: boolean;
    hour: number;
    minute: number;
    days: number[];
    firstName?: string | null;
};

export function greetingFor(hour: number): string {
    return hour < 12 ? 'Buenos días' : hour < 20 ? 'Buenas tardes' : 'Buenas noches';
}

export function briefingAlarmText(prefs: Pick<SummaryPrefs, 'hour' | 'firstName'>): { title: string; body: string } {
    const name = prefs.firstName?.trim() ? ` ${prefs.firstName.trim()}` : '';
    return { title: 'Vorian', body: `${greetingFor(prefs.hour)}${name} ☀️ ¿Te cuento tu día?` };
}

/** «Vorian Prueba» lives next to the real Vorian, with the same account: only the real one wakes the person up. */
const isTestApp = () => Constants.expoConfig?.extra?.testApp === true;

export function syncBriefingAlarm(prefs: SummaryPrefs): number | null {
    return configureBriefingAlarm({
        enabled: prefs.enabled && prefs.days.length > 0 && !isTestApp(),
        hour: prefs.hour,
        minute: prefs.minute,
        days: prefs.days,
        ...briefingAlarmText(prefs),
    });
}

/** Signed out: the alarm of the person who left stops ringing on this phone. */
export function stopBriefingAlarm(): void {
    syncBriefingAlarm({ enabled: false, hour: 8, minute: 0, days: [] });
}
