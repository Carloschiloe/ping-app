import { useEffect, useRef } from 'react';
import { StackActions } from '@react-navigation/native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { AppState, Platform } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { apiClient } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabase';
import { releaseChannel } from '../lib/realtimeChannels';
import { isQuietedByFocus, loadFocus } from '../utils/focusMode';
import { publicPingSurface } from '../api/agentSurfaceAdapter';
import { rememberPushToken } from '../utils/signOut';
import { createOnce, noticeAction } from '../utils/callNotice';
import { keepTrying } from '../utils/keepTrying';

function isExpoGo() {
    return Constants.appOwnership === 'expo';
}

const callKey = (data: any): string => data?.callId || `${data?.conversationId}:${data?.callType}`;

const doNavigate = (navigationRef: any, data: any) => {
    if (!data?.conversationId) return;

    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;

    setTimeout(() => {
        try {
            // They called again while I am already in the call with them.
            const here = nav.getCurrentRoute?.();
            if (here?.name === 'Call' && here.params?.conversationId === data.conversationId) return;
            nav.navigate('IncomingCall', {
                conversationId: data.conversationId,
                callType: data.callType || 'voice',
                callerName: data.callerName || 'Alguien',
                callerAvatar: data.callerAvatar || null,
                callId: data.callId || null,
                isGroup: !!data.isGroup,
                groupName: data.groupName || null,
            });
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

// «Contestar» on the notice itself: straight into the call, without ringing again.
const acceptCall = (navigationRef: any, data: any) => {
    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;
    setTimeout(() => {
        try {
            const here = nav.getCurrentRoute?.();
            if (here?.name === 'Call') {
                // In another call: the ringing screen knows how to change calls.
                if (here.params?.conversationId !== data.conversationId) doNavigate(navigationRef, data);
                return;
            }
            const params = {
                conversationId: data.conversationId,
                isVideo: data.callType === 'video',
                remoteUser: { full_name: data.callerName || 'Alguien' },
                isIncoming: true,
                callId: data.callId || null,
                isGroup: !!data.isGroup,
                groupName: data.groupName || null,
            };
            if (here?.name === 'IncomingCall') nav.dispatch(StackActions.replace('Call', params));
            else nav.navigate('Call', params);
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

// «Rechazar» on the notice: the caller is told and nothing rings here.
const rejectCall = async (navigationRef: any, data: any) => {
    const nav = navigationRef?.current ?? navigationRef;
    const here = nav?.getCurrentRoute?.();
    if (here?.name === 'Call' && here.params?.conversationId === data.conversationId) return;
    // In a group the others go on without me.
    if (!data.isGroup) {
        const topic = `call:${data.conversationId}`;
        const open = supabase.getChannels().find((channel) => channel.topic === `realtime:${topic}`);
        const channel = open ?? supabase.channel(topic, { config: { broadcast: { self: false } } });
        await channel.send({ type: 'broadcast', event: 'hangup', payload: {} }).catch(() => undefined);
        if (!open) releaseChannel(channel);
    }
    if (here?.name === 'IncomingCall' && here.params?.conversationId === data.conversationId) nav.goBack();
};

// A message or a commitment of a chat: that chat opens.
const openChat = async (navigationRef: any, queryClient: QueryClient, conversationId: string) => {
    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;
    const find = (data: any) => data?.conversations?.find((c: any) => c.id === conversationId);
    let conversation = find(queryClient.getQueryData(['conversations']));
    if (!conversation) {
        conversation = find(await queryClient
            .fetchQuery({ queryKey: ['conversations'], queryFn: () => apiClient.get('/conversations') })
            .catch(() => null));
    }
    if (!conversation) return;
    setTimeout(() => {
        try {
            const here = nav.getCurrentRoute?.();
            if (SCREENS_NOT_TO_INTERRUPT.has(here?.name)) return;
            const params = {
                conversationId,
                otherUser: conversation.otherUser,
                isGroup: conversation.isGroup,
                isSelf: conversation.isSelf,
                groupMetadata: conversation.groupMetadata,
                mode: conversation.mode || 'chat',
            };
            if (here?.name === 'Chat') {
                // A new screen for another chat: what was being written stays in its own.
                if (here.params?.conversationId !== conversationId) nav.dispatch(StackActions.replace('Chat', params));
                return;
            }
            // «initial: false» keeps the list of chats behind, for the way back.
            nav.navigate('Main', { screen: 'Chats', params: { screen: 'Chat', params, initial: false } }, { pop: true });
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

const openToday = (navigationRef: any) => {
    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;
    setTimeout(() => {
        try {
            if (SCREENS_NOT_TO_INTERRUPT.has(nav.getCurrentRoute?.()?.name)) return;
            nav.navigate('Main', { screen: 'Hoy' }, { pop: true });
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

// Lives as long as the app: each touch on a notice is attended once, even if
// the setup below runs again (it does when another account signs in).
const attendOnce = createOnce();

// A notice Ping wrote on its own lives in the chat with Ping; open it there.
const openPingChat = (navigationRef: any) => {
    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;
    setTimeout(() => {
        try {
            nav.navigate('Main', { screen: 'Chats', params: { screen: 'PingAI', params: { surface: publicPingSurface() } } });
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

// The day's summary: Vorian opens in live voice and says it out loud.
const SCREENS_NOT_TO_INTERRUPT = new Set(['Call', 'IncomingCall']);
export const spokenSummary = (data: any): string | null =>
    data?.type === 'ping_assistant' && data?.kind === 'daily_summary' && typeof data?.spoken === 'string' && data.spoken.trim()
        ? data.spoken
        : null;

const openBriefing = (navigationRef: any, briefing: string) => {
    const nav = navigationRef?.current ?? navigationRef;
    if (!nav) return;
    setTimeout(() => {
        try {
            if (SCREENS_NOT_TO_INTERRUPT.has(nav.getCurrentRoute?.()?.name)) return;
            nav.navigate('Main', {
                screen: 'Chats',
                params: { screen: 'PingAI', params: { surface: publicPingSurface(), startWith: 'voice', briefing, briefingAt: Date.now() } },
            });
        } catch {
            // Navigation may no longer be mounted.
        }
    }, 300);
};

const openPingNotice = (navigationRef: any, data: any) => {
    const briefing = spokenSummary(data);
    if (briefing) openBriefing(navigationRef, briefing);
    else openPingChat(navigationRef);
};

export const usePushNotifications = (navigationRef?: any) => {
    // Only the person matters: the session renews every hour and must not set all this up again.
    const userId = useAuth().user?.id;
    const queryClient = useQueryClient();
    const subscriptions = useRef<any[]>([]);
    const lastIncomingCallId = useRef<string | null>(null);

    useEffect(() => {
        let active = true;
        if (!userId) return;
        void loadFocus(userId);

        const handleIncomingCall = (data: any) => {
            const dedupeId = callKey(data);
            if (dedupeId && lastIncomingCallId.current === dedupeId) return;
            lastIncomingCallId.current = dedupeId;
            doNavigate(navigationRef, data);
        };

        // Foreground calls must work in Expo Go too. Supabase Realtime is the
        // in-app signal; remote push is an additional capability for native builds.
        const realtimeChannel = supabase
            .channel(`calls:user:${userId}`)
            .on('broadcast', { event: 'incoming_call' }, ({ payload }) => {
                handleIncomingCall(payload);
            })
            .subscribe();

        const configure = async () => {
            // Expo Go SDK 53+ cannot register remote Android push tokens.
            // Skipping the native module here avoids a red error screen while
            // preserving push registration in development/internal builds.
            if (Platform.OS === 'web' || isExpoGo()) return;

            const Notifications = await import('expo-notifications');
            if (!active) return;

            Notifications.setNotificationHandler({
                handleNotification: async (notification) => {
                    const show = !isQuietedByFocus(notification.request.content.data);
                    return {
                        shouldShowAlert: show,
                        shouldPlaySound: show,
                        shouldSetBadge: false,
                        shouldShowBanner: show,
                        shouldShowList: show,
                    };
                },
            });

            const attend = (response: import('expo-notifications').NotificationResponse) => {
                const { notification, actionIdentifier } = response;
                if (!attendOnce(`${notification.request.identifier}:${notification.date}:${actionIdentifier}`)) return;
                const data = notification.request.content.data as any;
                const action = noticeAction(data, actionIdentifier, notification.date);
                if (action.do === 'ring' || action.do === 'accept' || action.do === 'reject') {
                    // The same call may still arrive by the live line: it is already attended.
                    lastIncomingCallId.current = callKey(data);
                }
                if (action.do === 'ring') doNavigate(navigationRef, data);
                if (action.do === 'accept') acceptCall(navigationRef, data);
                if (action.do === 'reject') void rejectCall(navigationRef, data);
                if (action.do === 'assistant') openPingNotice(navigationRef, data);
                if (action.do === 'chat') void openChat(navigationRef, queryClient, action.conversationId);
                if (action.do === 'commitments') openToday(navigationRef);
            };

            // Before asking for the token: without internet that fails, and
            // the notices that do arrive must still open.
            subscriptions.current = [
                Notifications.addNotificationReceivedListener((notification) => {
                    const data = notification.request.content.data as any;
                    if (data?.type === 'incoming_call') handleIncomingCall(data);
                    // With the app open, the summary does not wait for a tap: Vorian starts talking.
                    const briefing = spokenSummary(data);
                    if (briefing) openBriefing(navigationRef, briefing);
                }),
                Notifications.addNotificationResponseReceivedListener(attend),
            ];

            // The app was closed and opened by tapping a notice.
            const launch = await Notifications.getLastNotificationResponseAsync();
            if (!active) return;
            if (launch) attend(launch);

            const enroll = keepTrying(async (first) => {
                try {
                    const token = await registerPushToken(Notifications, first);
                    if (!active || !token) return false;
                    void rememberPushToken(token);
                    await apiClient.post('/push/token', { token }, {}, { expectedUserId: userId });
                    return true;
                } catch (error) {
                    console.warn('[Push] Registration failed', {
                        message: error instanceof Error ? error.message : 'unknown',
                    });
                    throw error;
                }
            });
            // Coming back to the app, maybe after allowing the notices in the phone's settings.
            const back = AppState.addEventListener('change', (state) => { if (state === 'active') void enroll.again(); });
            subscriptions.current.push(back, { remove: enroll.stop });
            await enroll.again();
        };

        configure().catch((error) => {
            console.warn('[Push] Configuration unavailable', {
                message: error instanceof Error ? error.message : 'unknown',
            });
        });

        return () => {
            active = false;
            supabase.removeChannel(realtimeChannel);
            subscriptions.current.forEach((subscription) => subscription?.remove?.());
            subscriptions.current = [];
        };
    }, [navigationRef, queryClient, userId]);
};

async function registerPushToken(
    Notifications: typeof import('expo-notifications'),
    ask: boolean,
): Promise<string | undefined> {
    if (!Device.isDevice) return undefined;

    if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('calls', {
            name: 'Llamadas entrantes',
            importance: Notifications.AndroidImportance.MAX,
            sound: 'default',
            vibrationPattern: [0, 500, 200, 500, 200, 500],
            enableLights: true,
            lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
        await Notifications.setNotificationChannelAsync('default', {
            name: 'General',
            importance: Notifications.AndroidImportance.HIGH,
        });
    }

    await Notifications.setNotificationCategoryAsync('incoming_call', [
        {
            identifier: 'accept',
            buttonTitle: 'Contestar',
            options: { opensAppToForeground: true },
        },
        {
            identifier: 'reject',
            buttonTitle: 'Rechazar',
            options: { isDestructive: true, opensAppToForeground: false },
        },
    ]);

    const { status: existing } = await Notifications.getPermissionsAsync();
    const finalStatus = existing === 'granted'
        ? existing
        : ask ? (await Notifications.requestPermissionsAsync()).status : existing;

    if (finalStatus !== 'granted') return undefined;

    const projectId = Constants.expoConfig?.extra?.eas?.projectId
        ?? '0baf032d-de1a-49e7-9181-a5897927fb11';
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
    return token;
}
