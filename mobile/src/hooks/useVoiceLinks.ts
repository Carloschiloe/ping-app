import { useEffect, type RefObject } from 'react';
import { AppState } from 'react-native';
import * as Linking from 'expo-linking';
import { publicPingSurface } from '../api/agentSurfaceAdapter';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { dismissBriefingAlarm, setVoiceShortcut } from '../../modules/vorian-alarm';
import { syncBriefingAlarm } from '../utils/briefingAlarm';

// Ways into the live voice from outside the app:
//  - ping://briefing: the summary alarm rang; Vorian says the day out loud.
//  - ping://voz: the "Hablar con Vorian" shortcut on the app icon.
//  - ping://conducir: the "Modo conducir" shortcut and its notification.
// Also keeps the phone's summary alarm in step with Ajustes on every start.

export function voiceLinkKind(url: string | null | undefined): 'briefing' | 'voice' | 'driving' | null {
    if (!url) return null;
    const clean = url.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
    if (clean === 'ping://briefing') return 'briefing';
    if (clean === 'ping://voz') return 'voice';
    if (clean === 'ping://conducir') return 'driving';
    return null;
}

const LINK_WAIT_MS = 5000;
// The alarm can open Vorian behind a locked screen: the summary waits for the
// person as long as the alarm's own notice does (BriefingScheduler.kt).
const BRIEFING_WAIT_MS = 10 * 60_000;

export function openVoiceFromLink(
    navigationRef: any,
    kind: 'briefing' | 'voice' | 'driving',
    settled?: () => void,
    expiresAt = Date.now() + LINK_WAIT_MS,
): () => void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const go = (attempt: number) => {
        if (Date.now() > expiresAt) { settled?.(); return; }
        const nav = navigationRef?.current ?? navigationRef;
        if (!nav?.isReady?.()) {
            if (attempt < 25) timer = setTimeout(() => go(attempt + 1), 200);
            else settled?.();
            return;
        }
        settled?.();
        if (kind === 'briefing') dismissBriefingAlarm();
        try {
            if (kind === 'driving') {
                nav.navigate('Driving');
                return;
            }
            nav.navigate('Main', {
                screen: 'Chats',
                params: {
                    screen: 'PingAI',
                    params: kind === 'briefing'
                        ? { surface: publicPingSurface(), startWith: 'voice', briefingRequestAt: Date.now() }
                        : { surface: publicPingSurface(), startWith: 'voice', voiceAt: Date.now() },
                },
            });
        } catch { /* navigation not mounted any more */ }
    };
    go(0);
    return () => clearTimeout(timer);
}

/** `linkUsed` outlives a redraw of the screens (a new look): the link that opened the app is followed once. */
export function useVoiceLinks(navigationRef: any, linkUsed: RefObject<boolean>) {
    const { user } = useAuth();

    useEffect(() => {
        let disposed = false;
        let cancel: (() => void) | undefined;
        let active = AppState.currentState === 'active';
        let pending: ReturnType<typeof voiceLinkKind> = null;
        let expiresAt = 0;
        let receivedLink = false;
        const flush = () => {
            if (disposed || !active || !pending) return;
            cancel?.();
            cancel = openVoiceFromLink(navigationRef, pending, () => { pending = null; linkUsed.current = true; }, expiresAt);
        };
        const handle = (url: string | null) => {
            if (disposed) return;
            const kind = voiceLinkKind(url);
            if (kind) {
                receivedLink = true;
                pending = kind;
                expiresAt = Date.now() + (kind === 'briefing' ? BRIEFING_WAIT_MS : LINK_WAIT_MS);
                flush();
            }
        };
        if (!linkUsed.current) void Linking.getInitialURL().then(url => { if (!receivedLink) handle(url); }, () => undefined);
        const subscription = Linking.addEventListener('url', ({ url }) => handle(url));
        const appState = AppState.addEventListener('change', state => {
            const next = state === 'active';
            if (active === next) return;
            active = next;
            if (active) flush();
            else cancel?.();
        });
        return () => {
            disposed = true;
            cancel?.();
            subscription.remove();
            appState.remove();
        };
    }, [navigationRef, linkUsed]);

    useEffect(() => {
        if (!user?.id) return;
        let disposed = false;
        setVoiceShortcut();
        supabase
            .from('profiles')
            .select('full_name, assistant_daily_summary, assistant_summary_hour, assistant_summary_minute, assistant_summary_days')
            .eq('id', user.id)
            .single()
            .then(({ data }) => {
                if (disposed || !data) return;
                syncBriefingAlarm({
                    enabled: data.assistant_daily_summary !== false,
                    hour: data.assistant_summary_hour ?? 8,
                    minute: data.assistant_summary_minute ?? 0,
                    days: Array.isArray(data.assistant_summary_days) ? data.assistant_summary_days : [0, 1, 2, 3, 4, 5, 6],
                    firstName: data.full_name?.trim().split(/\s+/)[0] ?? null,
                });
            }, () => undefined);
        return () => { disposed = true; };
    }, [user?.id]);
}
