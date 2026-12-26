import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { DarkTheme, DefaultTheme, NavigationContainer, createNavigationContainerRef, type NavigationState, ThemeProvider } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '../context/AuthContext';
import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { usePushNotifications } from '../hooks/usePushNotifications';
import { useCommitmentSync } from '../hooks/useCommitmentSync';
import { useOfflineSync } from '../hooks/useOfflineSync';
import { sendPendingMessage } from '../utils/pendingMessageSender';
import { useOpenInVoice } from '../hooks/useOpenInVoice';
import { useVoiceLinks } from '../hooks/useVoiceLinks';
import { useWakeWord } from '../hooks/useWakeWord';
import { useInviteLinks } from '../hooks/useInviteLinks';
import type { ConversationsStackParamList, MainTabParamList, ProfileStackParamList, RootStackParamList } from './types';
import { FloatingTabBar } from '../design/FloatingTabBar';
import { GlassBackdrop, GlassStage } from '../design/Glass';
import { setLookBusyCheck, settleLook, useLook } from '../design/lookChoice';
import { PingOrb } from '../design/PingOrb';
import { colors, currentLook, themed } from '../design/tokens';

import AuthScreen from '../screens/AuthScreen';
import PasswordRecoveryScreen from '../screens/PasswordRecoveryScreen';
import CompleteProfileScreen from '../screens/CompleteProfileScreen';
import ConversationsScreen from '../screens/ConversationsScreen';
import ChatScreen from '../screens/ChatScreen';
import TaskHistoryScreen from '../screens/TaskHistoryScreen';
import NewChatScreen from '../screens/NewChatScreen';
import NewGroupScreen from '../screens/NewGroupScreen';
import ChatInfoScreen from '../screens/ChatInfoScreen';
import SharedContentScreen from '../screens/SharedContentScreen';
import SharedVisualContentScreen from '../screens/SharedVisualContentScreen';
import AddParticipantsScreen from '../screens/AddParticipantsScreen';
import ProfileScreen from '../screens/ProfileScreen';
import SettingsScreen from '../screens/SettingsScreen';
import AgentPreviewScreen from '../screens/AgentPreviewScreen';
import HoyScreen from '../screens/HoyScreen';
import WelcomeScreen from '../screens/WelcomeScreen';
import { hasSeenWelcome, markWelcomeSeen } from '../utils/welcome';
import { loadAppSoundsPreference } from '../utils/appSounds';
import CallScreen from '../screens/CallScreen';
import IncomingCallScreen from '../screens/IncomingCallScreen';
import DrivingScreen from '../screens/DrivingScreen';

const RootStack = createNativeStackNavigator<RootStackParamList>();
const ConversationsStackNav = createNativeStackNavigator<ConversationsStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

// Every screen paints its own glass; the navigator only needs the same tone
// underneath so nothing flashes between screens.
const navigationTheme = themed(() => ({
    ...(currentLook() === 'dark' ? DarkTheme : DefaultTheme),
    colors: {
        ...DarkTheme.colors,
        background: colors.ink,
        card: colors.surfaceSolid,
        text: colors.text,
        border: colors.separator,
        primary: colors.accent,
        notification: colors.accent,
    },
}));

// Inside the tabs the light of the page has to come through.
const clearTheme = themed(() => ({ ...navigationTheme, colors: { ...navigationTheme.colors, background: 'transparent' } }));

const ConversationsStack = () => {
    return (
    <ConversationsStackNav.Navigator>
        <ConversationsStackNav.Screen
            name="ConversationsList"
            component={ConversationsScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="Chat"
            component={ChatScreen}
            options={{ headerShown: false }}
        />
        <ConversationsStackNav.Screen
            name="TaskHistory"
            component={TaskHistoryScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="NewChat"
            component={NewChatScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="NewGroup"
            component={NewGroupScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="ChatInfo"
            component={ChatInfoScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="SharedContent"
            component={SharedContentScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="SharedVisualContent"
            component={SharedVisualContentScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="AddParticipants"
            component={AddParticipantsScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
        <ConversationsStackNav.Screen
            name="PingAI"
            component={AgentPreviewScreen}
            options={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}
        />
    </ConversationsStackNav.Navigator>
    );
};

const ProfileStackNav = createNativeStackNavigator<ProfileStackParamList>();

// Perfil opens on who you are; Ajustes slides in from it.
const ProfileStack = () => (
    <ProfileStackNav.Navigator screenOptions={{ headerShown: false, contentStyle: { backgroundColor: 'transparent' } }}>
        <ProfileStackNav.Screen name="ProfileHome" component={ProfileScreen} />
        <ProfileStackNav.Screen name="Settings" component={SettingsScreen} />
    </ProfileStackNav.Navigator>
);

const MainTabs = () => (
    <GlassBackdrop>
    <Tab.Navigator
        // The bar floats over every screen, and what scrolls melts away under it.
        layout={({ children, ...bar }) => <GlassStage over={<FloatingTabBar {...(bar as unknown as BottomTabBarProps)} />}><ThemeProvider value={clearTheme}>{children}</ThemeProvider></GlassStage>}
        tabBar={() => null}
        screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true, sceneStyle: { backgroundColor: 'transparent' } }}
    >
        <Tab.Screen name="Chats" component={ConversationsStack} options={{ title: 'Chats' }} />
        <Tab.Screen name="Hoy" component={HoyScreen} options={{ title: 'Pendientes' }} />
        <Tab.Screen name="Perfil" component={ProfileStack} options={{ title: 'Perfil' }} />
    </Tab.Navigator>
    </GlassBackdrop>
);

export const navigationRef = createNavigationContainerRef<RootStackParamList>();

// Changing the look draws every screen again. What the phone changes by itself
// waits until nobody is writing or about to answer a call.
const HOLD_LOOK = new Set(['Chat', 'PingAI', 'NewGroup', 'Call', 'IncomingCall', 'Driving', 'Auth', 'CompleteProfile', 'PasswordRecovery']);
setLookBusyCheck(() => navigationRef.isReady() && HOLD_LOOK.has(navigationRef.getCurrentRoute()?.name ?? ''));

// Inner component to use hooks with navigation context
const PushNotificationHandler = () => {
    usePushNotifications(navigationRef);
    useCommitmentSync();
    useOfflineSync(sendPendingMessage);
    useOpenInVoice(navigationRef);
    useVoiceLinks(navigationRef);
    useWakeWord(navigationRef);
    return null;
};

export const AppNavigator = () => {
    const { session, user, profile, initialized, profileComplete, passwordRecoveryPending } = useAuth();
    const userId = user?.id ?? null;
    const look = useLook();
    const placeKept = useRef<{ owner: string | null; state?: NavigationState }>({ owner: null });
    // null while it is being read for this person.
    const [welcome, setWelcome] = useState<{ owner: string; seen: boolean } | null>(null);
    const welcomeSeen = welcome && welcome.owner === userId ? welcome.seen : null;

    useEffect(() => {
        void loadAppSoundsPreference();
    }, []);

    useEffect(() => {
        let alive = true;
        if (userId) hasSeenWelcome(userId).then((seen) => { if (alive) setWelcome({ owner: userId, seen }); });
        return () => { alive = false; };
    }, [userId]);

    const finishWelcome = () => {
        if (!userId) return;
        setWelcome({ owner: userId, seen: true });
        void markWelcomeSeen(userId);
    };

    const signedIn = !!session && !!profileComplete && !passwordRecoveryPending;
    useInviteLinks(signedIn && !!welcomeSeen, navigationRef);
    if (!initialized || (session && profileComplete === null) || (signedIn && welcomeSeen === null)) {
        return (
            <GlassBackdrop>
                <View style={styles.loading}>
                    <PingOrb size={120} state="thinking" />
                </View>
            </GlassBackdrop>
        );
    }

    return (
        <NavigationContainer
            key={`${userId ?? 'signed-out'}:${look}`}
            ref={navigationRef}
            theme={navigationTheme}
            // A new look opens on the very screen where the person was.
            initialState={placeKept.current.owner === userId ? placeKept.current.state : undefined}
            onStateChange={(state) => {
                placeKept.current = { owner: userId, state };
                settleLook();
            }}
        >
            {/* Permissions are asked only after the welcome has said what they are for. */}
            {signedIn && welcomeSeen && <PushNotificationHandler />}
            <RootStack.Navigator screenOptions={{ headerShown: false }}>
                {passwordRecoveryPending ? (
                    <RootStack.Screen name="PasswordRecovery" component={PasswordRecoveryScreen} />
                ) : session && profileComplete && !welcomeSeen ? (
                    <RootStack.Screen name="Welcome">
                        {() => <WelcomeScreen firstName={profile?.full_name?.split(' ')[0]} onDone={finishWelcome} />}
                    </RootStack.Screen>
                ) : session && profileComplete ? (
                    <RootStack.Screen name="Main" component={MainTabs} />
                ) : session ? (
                    <RootStack.Screen name="CompleteProfile" component={CompleteProfileScreen} />
                ) : (
                    <RootStack.Screen name="Auth" component={AuthScreen} />
                )}
                {/* Always registered so navigationRef can reach them from root */}
                <RootStack.Screen
                    name="IncomingCall"
                    component={IncomingCallScreen}
                    options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
                <RootStack.Screen
                    name="Driving"
                    component={DrivingScreen}
                    options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
                <RootStack.Screen
                    name="Call"
                    component={CallScreen}
                    options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
                />
            </RootStack.Navigator>
        </NavigationContainer>
    );
};

const styles = StyleSheet.create({
    loading: { flex: 1, justifyContent: 'center', alignItems: 'center' },
});
