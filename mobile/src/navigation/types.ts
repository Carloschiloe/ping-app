import type { CompositeNavigationProp, NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { AgentChatContext } from '../utils/agentChat';

export type ChatRouteParams = {
    conversationId: string;
    otherUser?: any | null;
    isSelf?: boolean;
    isGroup?: boolean;
    groupMetadata?: any | null;
    mode?: 'chat' | 'operation';
    scrollToMessageId?: string;
    /** Opens the chat's search; a new value each time. */
    searchAt?: number;
    commitmentId?: string;
    commitmentTitle?: string;
};

export type SharedContentRouteParams = {
    conversationId: string;
    title: string;
    otherUser?: any | null;
    isSelf?: boolean;
    isGroup?: boolean;
    groupMetadata?: any | null;
};

export type ConversationsStackParamList = {
    ConversationsList: undefined;
    Chat: ChatRouteParams;
    NewChat: undefined;
    NewGroup: undefined;
    TaskHistory: {
        conversationId: string;
        isGroup?: boolean;
        title?: string;
    };
    ChatInfo: {
        conversationId: string;
        otherUser?: any | null;
        isGroup?: boolean;
        isSelf?: boolean;
        groupMetadata?: any | null;
        mode?: 'chat' | 'operation';
    };
    SharedContent: SharedContentRouteParams & {
        category: 'audio' | 'document' | 'link';
    };
    SharedVisualContent: SharedContentRouteParams;
    AddParticipants: {
        conversationId: string;
    };
    /** Main Ping entrypoint: unified Agent Core. */
    PingAI: AgentCoreRouteParams | undefined;
    // M-1G — preview interna del nuevo Agent read-only. `conversationId`
    // opcional: ausente = Agent global (sin scope), presente = Agent
    // scoped a esa conversación (sección 8 del ticket).
};

type AgentCoreRouteParams = {
    conversationId?: string;
    currentCommitmentId?: string;
    surface?: 'mobile_text' | 'tablet';
    /** Open Ping in a live voice conversation instead of the text chat. */
    startWith?: 'voice';
    /** The day's summary for the live voice to say out loud, and when it arrived. */
    briefing?: string;
    briefingAt?: number;
    /** The summary alarm rang: fetch the day and say it. */
    briefingRequestAt?: number;
    /** Open the voice now ("Hola Vorian", the app-icon shortcut). */
    voiceAt?: number;
    /** The chat Vorian was opened from, so its suggestions fit that chat. */
    chatContext?: AgentChatContext;
};

export type MainTabParamList = {
    Chats: NavigatorScreenParams<ConversationsStackParamList> | undefined;
    /** openId: the commitment to show right away; openAt tells two requests apart. */
    Hoy: { openId?: string; openAt?: number } | undefined;
    Perfil: NavigatorScreenParams<ProfileStackParamList> | undefined;
};

export type ProfileStackParamList = {
    ProfileHome: undefined;
    Settings: undefined;
};

export type RootStackParamList = {
    Main: NavigatorScreenParams<MainTabParamList> | undefined;
    Welcome: undefined;
    Auth: undefined;
    CompleteProfile: undefined;
    PasswordRecovery: undefined;
    IncomingCall: any;
    Driving: undefined;
    Call: {
        conversationId: string;
        otherUser?: any | null;
        isGroup?: boolean;
        groupName?: string;
        type: 'voice' | 'video';
    };
};

export type ChatsTabNavigationProp = BottomTabNavigationProp<MainTabParamList, 'Chats'>;
export type ConversationsStackNavigationProp = NativeStackNavigationProp<ConversationsStackParamList>;
export type ChatScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'Chat'>;
export type ChatInfoScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'ChatInfo'>;
export type SharedContentScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'SharedContent'>;
export type SharedVisualContentScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'SharedVisualContent'>;
export type TaskHistoryScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'TaskHistory'>;
export type AddParticipantsScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'AddParticipants'>;
export type ConversationsListScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'ConversationsList'>;
export type AgentCoreScreenProps = NativeStackScreenProps<ConversationsStackParamList, 'PingAI'>;
export type ChatCompositeNavigationProp = CompositeNavigationProp<
    NativeStackNavigationProp<ConversationsStackParamList, 'Chat'>,
    NativeStackNavigationProp<RootStackParamList>
>;
