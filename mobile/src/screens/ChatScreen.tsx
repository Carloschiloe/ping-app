import React, { useState, useEffect, useRef } from 'react';
import {
    View,
    Text,
    FlatList,
    KeyboardAvoidingView,
    Platform,
    ActivityIndicator,
    StyleSheet,
    StatusBar,
    Alert,
    TouchableOpacity,
    Animated,
    Linking,
    Modal,
} from 'react-native';
import { CachedImage } from '../design/CachedImage';
import { useVideoPlayer, VideoView } from 'expo-video';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import {
    useConversationGroupTasks,
    useCreateCommitment,
    useCreateSharedCommitmentProposal,
    useConversationOperationState,
    useToggleOperationChecklistItem,
    useCommitmentOperationAction,
    useSetPinnedMessage,
    useSetActiveOperationCommitment,
    useConversations,
    useDeleteMessage,
    useChatBlock,
} from '../api/queries';
import { ReportSheet, type ReportTarget } from '../components/safety/ReportSheet';
import { useAuth } from '../context/AuthContext';
import MentionPopup from '../components/MentionPopup';
import Reanimated, { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import MessageItemCard from '../components/MessageItem';
import { ChatSearchField, ChatSearchSteps } from '../components/chat/ChatSearch';
import { useChatSearch } from '../hooks/useChatSearch';
import { SelectionBar } from '../components/chat/SelectionBar';
import { ChatScrollProvider } from '../components/chat/BubbleLight';
import { LiveActivityBubble } from '../components/LiveActivityBubble';
import { apiClient } from '../api/client';
import { useMediaPicker, LocalMediaDraft } from '../hooks/useMediaPicker';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { useChatPresence } from '../hooks/useChatPresence';
import { useChatMessages } from '../hooks/useChatMessages';
import { ChatHeader } from '../components/ChatHeader';
import { ChatInput, ChatInputHandle } from '../components/ChatInput';
import { AISuggestionModal } from '../components/AISuggestionModal';
import { OperationPanel } from '../components/OperationPanel';
import { ReactionsModal } from '../components/ReactionsModal';
import { SummaryModal, type ChatSummary } from '../components/SummaryModal';
import { summaryCommitments } from '../utils/chatSummaryCommitments';
import { readSavedSummary, saveSummary } from '../utils/summaryCache';
import { awaitingMyAnswer } from '../utils/commitmentPrimaryAction';
import { CommitmentsStrip } from '../components/CommitmentsStrip';
import { MessageActionsModal } from '../components/MessageActionsModal';
import { ForwardMessagesModal } from '../components/ForwardMessagesModal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { format } from 'date-fns/format';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChatCompositeNavigationProp, ChatScreenProps } from '../navigation/types';
import { useChatOperation } from '../hooks/useChatOperation';
import LocationConfirmModal from '../components/LocationConfirmModal';
import { Glass, GlassBackdrop, GlassStage, EdgeCover } from '../design/Glass';
import { colors, gradients, radius, space, currentLook, night, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { createClientMessageId } from '../utils/synchronization';
import {
    canDeleteMessages,
    isForwardableMessage,
    orderMessagesForForward,
    isConfirmedMessageId,
} from '../utils/messageActions';
import {
    isGroupNotice,
    resolveMessageAttachmentPresentation,
    resolveMessageContent,
    resolveMessageMetadata,
    resolvableAttachmentId,
    resolveReactionEmoji,
} from '../utils/messageCompat';
import { resolveMediaTapPresentation } from '../utils/messagePresentation';
import { getChatKeyboardBehavior, getChatKeyboardOffset } from '../utils/chatKeyboard';
import { formatRecordingDuration } from '../utils/audioRecording';
import { draftOf, keepDraft, useDraftText } from '../utils/chatDrafts';
import { getMessageFocusDecision } from '../utils/messageFocus';
import { publicPingSurface } from '../api/agentSurfaceAdapter';
import { PingActivityCard } from '../components/PingActivityCard';
import {
    copyAttachmentImageAsync,
    saveAttachmentForUserAsync,
    shareAttachmentAsync,
} from '../utils/attachmentActions';
import { resolveAttachmentUrl, resolvePrivateFileUrl } from '../lib/privateFiles';
import { confirmAction } from '../design/ConfirmDialog';
import { isNewIncomingMessage, playAppSound } from '../utils/appSounds';

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatTime(iso: string) {
    return format(new Date(iso), 'HH:mm');
}

function formatDateDivider(iso: string) {
    const d = new Date(iso);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);
    if (d.toDateString() === today.toDateString()) return 'Hoy';
    if (d.toDateString() === yesterday.toDateString()) return 'Ayer';
    return d.toLocaleDateString('es-CL', { weekday: 'long', day: 'numeric', month: 'long' });
}

function avatarColor(str: string) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) hash = str.charCodeAt(i) + ((hash << 5) - hash);
    return gradients.avatar[Math.abs(hash) % gradients.avatar.length][0];
}

// When to jump again to a message that is being reached.
const REACH_AT_MS = [60, 250, 500, 800, 1200];

// ─── Component ──────────────────────────────────────────────────────────────

export default function ChatScreen({ route }: ChatScreenProps) {
    const navigation = useNavigation<ChatCompositeNavigationProp>();
    const { conversationId, otherUser, isSelf, isGroup, groupMetadata } = route.params;
    // A block between the two people of a direct chat replaces the composer.
    const { data: chatBlock } = useChatBlock(conversationId, !isGroup && !isSelf);
    const chatBlocked = !!(chatBlock?.blockedByMe || chatBlock?.blockedMe);
    const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
    const [messageWindowTarget, setMessageWindowTarget] = useState(route.params.scrollToMessageId);
    const handledScrollTargetRef = useRef<string | null>(null);
    const { user, profile } = useAuth();
    const isFocused = useIsFocused();
    const queryClient = useQueryClient();
    const safeAreaInsets = useSafeAreaInsets();

    // UI States
    const [text, setText] = useState(() => draftOf(conversationId)?.text ?? '');
    const [sendingMedia, setSendingMedia] = useState(false);
    const [selectedMsg, setSelectedMsg] = useState<any>(null);
    const [replyingToMsg, setReplyingToMsg] = useState<any>(null);
    const [viewerMedia, setViewerMedia] = useState<{ url: string, type: 'image' | 'video' } | null>(null);
    const viewerVideoPlayer = useVideoPlayer(null);

    useEffect(() => {
        if (viewerMedia?.type === 'video') {
            viewerVideoPlayer.replace(viewerMedia.url);
            viewerVideoPlayer.play();
        } else {
            viewerVideoPlayer.pause();
        }
    }, [viewerMedia, viewerVideoPlayer]);

    // Canonical pre-send media preview (video only — see useMediaPicker's
    // LocalMediaDraft). Selecting/recording a video freezes a draft here
    // instead of uploading immediately; Cancel discards it with zero
    // attachment/message/storage writes, Send performs exactly one upload
    // attempt from the frozen draft. Reuses the same in-app VideoView player
    // pattern as the sent-message viewer above — never a browser/Supabase URL.
    const [videoDraft, setVideoDraft] = useState<LocalMediaDraft | null>(null);
    const draftVideoPlayer = useVideoPlayer(null);

    useEffect(() => {
        if (videoDraft) {
            draftVideoPlayer.replace(videoDraft.uri);
            draftVideoPlayer.play();
        } else {
            draftVideoPlayer.pause();
        }
    }, [videoDraft, draftVideoPlayer]);

    const [summary, setSummary] = useState<ChatSummary | null>(null);
    const [isSummarizing, setIsSummarizing] = useState(false);
    const summaryRequestRef = useRef(0);
    const [multiSelect, setMultiSelect] = useState<string[]>([]);
    const [forwardModalVisible, setForwardModalVisible] = useState(false);
    // Forwarding one message from its menu picks it only while the list of chats is
    // open. Left picked after closing, the chat stayed in picking mode, where
    // holding a message no longer opens its menu.
    const forwardingFromMenu = useRef(false);
    const [isForwarding, setIsForwarding] = useState(false);
    const [isDeleting, setIsDeleting] = useState(false);
    const [isAttachmentActionBusy, setIsAttachmentActionBusy] = useState(false);
    const [suggestionModalVisible, setSuggestionModalVisible] = useState(false);
    const [suggestionData, setSuggestionData] = useState<any>(null);
    const [viewingReactionsMsg, setViewingReactionsMsg] = useState<any>(null);
    const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
    const [mentionQuery, setMentionQuery] = useState<string | null>(null);
    const [mentionedUserId, setMentionedUserId] = useState<string | null>(() => draftOf(conversationId)?.mentionedUserId ?? null);
    useEffect(() => { keepDraft(conversationId, text, mentionedUserId); }, [conversationId, text, mentionedUserId]);
    // Opened from a notice, the chat can show before the drafts are read.
    const storedDraft = useDraftText(conversationId);
    const draftTaken = useRef(!!storedDraft);
    useEffect(() => {
        if (draftTaken.current || !storedDraft) return;
        draftTaken.current = true;
        setText((current) => current || storedDraft);
        setMentionedUserId((current) => current ?? draftOf(conversationId)?.mentionedUserId ?? null);
    }, [conversationId, storedDraft]);
    const [groupParticipants, setGroupParticipants] = useState<{ id: string; full_name: string; email: string }[]>([]);
    const menuAnim = useRef(new Animated.Value(300)).current;
    const listRef = useRef<FlatList>(null);
    const reaching = useRef<ReturnType<typeof setTimeout>[]>([]);
    const stopReaching = React.useCallback(() => {
        reaching.current.forEach(clearTimeout);
        reaching.current = [];
    }, []);
    useEffect(() => stopReaching, [stopReaching]);
    const swipeableRowRefs = useRef(new Map());
    const chatScroll = useSharedValue(0);
    const chatMoves = useSharedValue(0);
    const bubbleSky = React.useMemo(() => ({ scroll: chatScroll, moves: chatMoves }), [chatMoves, chatScroll]);
    const onChatScroll = useAnimatedScrollHandler({
        onScroll: (event) => { chatScroll.value = event.contentOffset.y; },
        onMomentumEnd: () => { chatMoves.value += 1; },
    });

    const isMultiSelecting = multiSelect.length > 0;
    const selectedMessageIds = React.useMemo(() => new Set(multiSelect), [multiSelect]);

    // Hooks Logic
    const {
        messages,
        isLoading: isMessagesLoading,
        isError: isMessagesError,
        isFetching: isMessagesFetching,
        retryMessages,
        isSending,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        targetFound,
        sendMessage,
        reactToMessage,
        retryPendingMessage,
        discardPendingMessage,
    } = useChatMessages(conversationId, user, isFocused, messageWindowTarget);

    useEffect(() => {
        if (route.params.scrollToMessageId) setMessageWindowTarget(route.params.scrollToMessageId);
    }, [route.params.scrollToMessageId]);

    // A soft chime when someone else's message lands in the open chat.
    const newestMessageIdRef = useRef<string | null>(null);
    const newestMessage = messages?.[0];
    useEffect(() => {
        newestMessageIdRef.current = null;
    }, [conversationId]);
    useEffect(() => {
        if (!newestMessage?.id) return;
        // Coming back from an old part of the chat is not a message arriving.
        const justSent = Date.now() - new Date(newestMessage.created_at).getTime() < 10 * 60_000;
        if (isFocused && justSent && isNewIncomingMessage(newestMessageIdRef.current, newestMessage, user?.id)) {
            playAppSound('received');
        }
        newestMessageIdRef.current = newestMessage.id;
    }, [newestMessage, isFocused, user?.id]);

    const { activeTypers, handleTyping, broadcastRecording } = useChatPresence(conversationId, user);
    const [activityClock, setActivityClock] = useState(Date.now());
    const remoteRecorder = activeTypers.find((activity) => activity.isRecording);

    useEffect(() => {
        if (!remoteRecorder) return;
        setActivityClock(Date.now());
        const timer = setInterval(() => setActivityClock(Date.now()), 1_000);
        return () => clearInterval(timer);
    }, [remoteRecorder]);
    const { data: groupTasks = [] } = useConversationGroupTasks(conversationId);
    // Only operation chats have operation state; asking for it in a plain chat is a wasted
    // request that fails while the operation module is off.
    const { data: operationState, isLoading: isOperationStateLoading } = useConversationOperationState(
        route.params.mode === 'operation' ? conversationId : null,
    );
    const { mutateAsync: createCommitment, isPending: isPendingCommitment } = useCreateCommitment();
    const {
        mutateAsync: createSharedProposal,
        isPending: isPendingSharedProposal,
    } = useCreateSharedCommitmentProposal();
    const { mutate: toggleChecklistItem } = useToggleOperationChecklistItem(conversationId);
    const { mutateAsync: runCommitmentAction } = useCommitmentOperationAction();
    const { mutate: setPinnedMessage } = useSetPinnedMessage(conversationId);
    const { mutateAsync: deleteMessage } = useDeleteMessage(conversationId);
    const { data: conversationsData } = useConversations();
    const { mutate: setActiveCommitment } = useSetActiveOperationCommitment(conversationId);

    const {
        conversationMode,
        pinnedMessageId,
        activeOperationCommitment,
        openOperationTasks,
        pendingOperationAction,
        operationFeedback,
        locationFeedback,
        pendingLocation,
        locationLoading,
        locationError,
        handleShareLocation,
        confirmShareLocation,
        cancelShareLocation,
        handleOperationAction,
        handleClearActiveCommitment,
        handleClearPinnedMessage,
    } = useChatOperation({
        conversationId,
        routeMode: route.params.mode,
        operationState,
        groupTasks,
        sendMessage,
        runCommitmentAction,
        setPinnedMessage,
        setActiveCommitment,
        invalidateOperationState: () => queryClient.invalidateQueries({ queryKey: ['conversation-operation-state', conversationId] }),
    });

    const reactionGroups = React.useMemo(() => {
        const reactions = viewingReactionsMsg?.message_reactions;
        if (!Array.isArray(reactions) || reactions.length === 0) return [];
        const counts = reactions.reduce((acc: Record<string, number>, r: any) => {
            const emoji = resolveReactionEmoji(r);
            if (emoji) acc[emoji] = (acc[emoji] || 0) + 1;
            return acc;
        }, {} as Record<string, number>);
        return Object.keys(counts).map((emoji) => ({ emoji, count: counts[emoji] }));
    }, [viewingReactionsMsg]);

    // ─── Phase 7/26: Fetch Group Participants ──────────────────────────────
    useEffect(() => {
        if (!conversationId) return;
        const fetchParticipants = async () => {
            try {
                const response = await apiClient.get(`/conversations/${conversationId}/participants`);
                const participantsArray = Array.isArray(response) ? response : (response?.data || []);
                if (Array.isArray(participantsArray) && participantsArray.length > 0) {
                    const profiles = participantsArray.map((p: any) => p.profiles).filter(Boolean);
                    setGroupParticipants(profiles);
                } else if (!isGroup && otherUser) {
                    setGroupParticipants([
                        { id: user?.id || '', full_name: profile?.full_name || '', email: user?.email || '' },
                        { id: otherUser.id, full_name: otherUser.full_name, email: otherUser.email }
                    ]);
                }
            } catch (err) {
                console.error('[Mention] Failed to fetch participants', err);
            }
        };
        fetchParticipants();
    }, [conversationId, isGroup, otherUser, profile?.full_name, user]);

    // Vorian opened from here suggests questions about this chat.
    const openVorian = React.useCallback(() => {
        const name = isSelf ? null : (isGroup ? groupMetadata?.name : otherUser?.full_name?.trim().split(' ')[0]);
        const focus = summaryCommitments(groupTasks, user?.id).open[0]?.title ?? null;
        navigation.navigate('PingAI', {
            conversationId,
            surface: publicPingSurface(),
            chatContext: { kind: isSelf ? 'self' : (isGroup ? 'group' : 'direct'), name, focus },
        });
    }, [conversationId, groupMetadata?.name, groupTasks, isGroup, isSelf, navigation, otherUser?.full_name, user?.id]);

    // ─── Header Navigation Options ──────────────────────────────────────────
    const handleSummarize = React.useCallback(async () => {
        // The sheet opens at once and says it is working; the summary fills it.
        // Closing it before the answer arrives drops that answer.
        const request = ++summaryRequestRef.current;
        // With no message since the last summary, that summary still holds.
        const newestId = newestMessage?.id;
        const saved = user?.id ? await readSavedSummary(user.id, conversationId, newestId) : null;
        if (request !== summaryRequestRef.current) return;
        if (saved) {
            setSummary(saved);
            return;
        }
        setIsSummarizing(true);
        try {
            const res = await apiClient.post('/ai/summarize', { conversationId });
            if (request !== summaryRequestRef.current) return;
            const fresh: ChatSummary = { text: res.summary || 'No se pudo generar el resumen.', sections: res.sections ?? null, messageCount: res.messageCount };
            setSummary(fresh);
            if (user?.id) saveSummary(user.id, conversationId, newestId, fresh);
        } catch {
            if (request !== summaryRequestRef.current) return;
            console.error('[AI] Summarize failed');
            Alert.alert('No se pudo hacer el resumen', 'Inténtalo nuevamente.');
        } finally {
            if (request === summaryRequestRef.current) setIsSummarizing(false);
        }
    }, [conversationId, newestMessage?.id, user?.id]);
    const closeSummary = React.useCallback(() => {
        summaryRequestRef.current += 1;
        setIsSummarizing(false);
        setSummary(null);
    }, []);

    // ─── Handlers ────────────────────────────────────────────────────────────

    const handleSend = () => {
        if (!text.trim()) return;
        playAppSound('sent');
        sendMessage({
            text: text.trim(),
            reply_to_id: replyingToMsg?.id,
            mentioned_user_id: mentionedUserId || undefined
        });
        setText('');
        setReplyingToMsg(null);
        setMentionedUserId(null);
        setMentionQuery(null);
    };

    const handleTextChange = (t: string) => {
        setText(t);
        handleTyping(t.trim().length > 0);

        // Mention Logic
        const atIndex = t.lastIndexOf('@');
        if (atIndex !== -1 && (atIndex === 0 || t[atIndex - 1] === ' ')) {
            const query = t.substring(atIndex + 1);
            setMentionQuery(query);
        } else {
            setMentionQuery(null);
        }
    };

    const filteredMentionParticipants = React.useMemo(() => {
        if (mentionQuery === null) return [];
        const normalizedQuery = mentionQuery.toLowerCase();
        return groupParticipants.filter((participant) =>
            participant.full_name?.toLowerCase().includes(normalizedQuery) ||
            participant.email?.toLowerCase().includes(normalizedQuery)
        );
    }, [groupParticipants, mentionQuery]);

    const handleSelectMention = (p: any) => {
        const atIndex = text.lastIndexOf('@');
        const before = text.substring(0, atIndex);
        setText(`${before}@${p.full_name || p.email.split('@')[0]} `);
        setMentionedUserId(p.id);
        setMentionQuery(null);
    };

    const loadedIds = React.useMemo(() => messages.map((message) => message.id as string), [messages]);
    const loadedIdsRef = useRef(loadedIds);
    loadedIdsRef.current = loadedIds;
    // Rows far away have no size yet and the first jump stops short, so it is
    // repeated while they are measured. Touching the chat ends it.
    const reachMessage = React.useCallback((messageId: string) => {
        if (!loadedIdsRef.current.includes(messageId)) return false;
        stopReaching();
        reaching.current = REACH_AT_MS.map((ms) => setTimeout(() => {
            const index = loadedIdsRef.current.indexOf(messageId);
            if (index !== -1) listRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0.5 });
        }, ms));
        return true;
    }, [stopReaching]);
    const scrollToMessage = React.useCallback((messageId: string) => {
        if (!reachMessage(messageId)) return false;
        setHighlightedMsgId(messageId);
        setTimeout(() => setHighlightedMsgId(null), 3000);
        return true;
    }, [reachMessage]);

    // ─── Search in this chat ─────────────────────────────────────────────────
    // Leaving an old part of the chat goes back to its newest messages.
    const leaveOldPart = React.useCallback(() => setMessageWindowTarget(undefined), []);
    const search = useChatSearch({
        conversationId,
        loadedIds,
        bringMessage: setMessageWindowTarget,
        scrollToMessage: reachMessage,
        onClose: leaveOldPart,
    });
    const { start: startSearch, current: foundId, term: foundTerm } = search;
    useEffect(() => {
        if (route.params.searchAt) startSearch();
    }, [route.params.searchAt, startSearch]);

    // Canonical native-media launch boundary: the chat composer's TextInput
    // must relinquish focus/dismiss the keyboard before any camera/gallery/
    // document picker is presented (see useMediaPicker.ts's
    // dismissComposerKeyboard) — otherwise the software keyboard remains
    // visible over the native fullscreen surface, since presenting an
    // unrelated native modal never implicitly blurs the still-focused
    // TextInput that triggered it.
    const chatInputRef = useRef<ChatInputHandle>(null);

    const {
        prewarmAppConfig,
        openCamera,
        openGallery,
        openDocumentPicker,
        sendMediaDraft,
    } = useMediaPicker({
        conversationId,
        onMediaSent: (payload) => {
            playAppSound('sent');
            sendMessage({ ...payload, reply_to_id: replyingToMsg?.id });
            setReplyingToMsg(null);
        },
        setSendingMedia,
        onVideoDraft: (draft) => setVideoDraft(draft),
        isComposerFocused: () => chatInputRef.current?.isComposerFocused() ?? false,
        blurComposer: () => chatInputRef.current?.blurComposer(),
    });

    // A blank commitment for this chat, filled in by the user.
    const startNewCommitment = () => {
        setSuggestionData({ title: '', type: 'task', dueAt: null, assignedToUserId: user?.id });
        setSuggestionModalVisible(true);
    };

    const cancelVideoDraft = () => setVideoDraft(null);

    const confirmVideoDraft = async () => {
        if (!videoDraft) return;
        const draft = videoDraft;
        setVideoDraft(null);
        await sendMediaDraft(draft);
    };

    const {
        startRecording,
        stopRecording,
        isRecording,
        recordingUri,
        recordingDurationMs,
        cancelAudio,
        uploadAudio,
    } = useAudioRecorder({
        conversationId,
        onAudioSent: (payload) => {
            playAppSound('sent');
            sendMessage({ ...payload, reply_to_id: replyingToMsg?.id });
            setReplyingToMsg(null);
        },
        onRecordingStateChange: (isRecording) => broadcastRecording(isRecording),
        setSendingMedia
    });

    // ─── Scroll to Message logic ─────────────────────────────────────────────
    useEffect(() => {
        const requestedMessageId = route.params?.scrollToMessageId;
        const focusDecision = getMessageFocusDecision({
            requestedMessageId,
            handledMessageId: handledScrollTargetRef.current,
            targetFound,
            loadedMessageIds: messages.map((message) => message.id),
        });
        if (requestedMessageId && focusDecision !== 'idle' && focusDecision !== 'already_handled') {
            if (focusDecision === 'unavailable') {
                handledScrollTargetRef.current = requestedMessageId;
                Alert.alert('Mensaje no disponible', 'El mensaje fue eliminado o ya no está disponible.');
                navigation.setParams({ scrollToMessageId: undefined });
                return;
            }
            if (focusDecision === 'ready' && scrollToMessage(requestedMessageId)) {
                handledScrollTargetRef.current = requestedMessageId;
                navigation.setParams({ scrollToMessageId: undefined });
            }
            return;
        }

        if (messages.length === 0) return;
        if (route.params?.commitmentTitle) {
            const title = route.params.commitmentTitle.toLowerCase();
            const target = messages.find(m => m.text?.toLowerCase().includes(title));
            if (target?.id) {
                scrollToMessage(target.id);
            }
            // Once: otherwise each new message would drag the chat back to it.
            navigation.setParams({ commitmentTitle: undefined });
        }
    }, [route.params?.scrollToMessageId, route.params?.commitmentTitle, messages, navigation, scrollToMessage, targetFound]);

    // ─── Multi-select Logic ───
    const toggleSelect = React.useCallback((id: string) => {
        setMultiSelect(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    }, []);
    const cancelMultiSelect = React.useCallback(() => setMultiSelect([]), []);

    const selectedMessages = messages.filter((message) => selectedMessageIds.has(message.id));
    const canDeleteSelection = canDeleteMessages(selectedMessages, user?.id);

    const confirmDelete = async (messageIds: string[]) => {
        const count = messageIds.length;
        if (!count || isDeleting) return;

        const ok = await confirmAction({
            title: count === 1 ? 'Eliminar mensaje' : `Eliminar ${count} mensajes`,
            message: count === 1
                ? 'Se eliminará para todos los participantes. Esta acción no se puede deshacer.'
                : 'Se eliminarán para todos los participantes. Esta acción no se puede deshacer.',
        });
        if (!ok) return;

        setIsDeleting(true);
        let deletedCount = 0;
        try {
            for (const messageId of messageIds) {
                await deleteMessage(messageId);
                deletedCount += 1;
            }
            setMultiSelect([]);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } catch (error) {
            console.warn('[Chat] Message delete rejected', {
                requested: messageIds.length,
                deleted: deletedCount,
                error: error instanceof Error ? error.message : 'unknown',
            });
            if (deletedCount > 0) {
                const remainingIds = messageIds.slice(deletedCount);
                setMultiSelect((current) => current.filter((id) => remainingIds.includes(id)));
            }
            Alert.alert(
                'No se pudo completar',
                deletedCount > 0
                    ? `Se eliminaron ${deletedCount} de ${messageIds.length} mensajes. Los demás permanecen en el chat.`
                    : 'No se eliminó ningún mensaje. Comprueba tu conexión e inténtalo nuevamente.'
            );
        } finally {
            setIsDeleting(false);
        }
    };

    const deleteSelected = () => {
        if (!canDeleteSelection) {
            Alert.alert(
                'Selección no eliminable',
                'Sólo puedes eliminar tus propios mensajes que ya fueron enviados.'
            );
            return;
        }
        confirmDelete(selectedMessages.map((message) => message.id));
    };

    // Signed links last a minute and the list no longer renews them, so a
    // file the user opens, shares or saves gets a link that is valid now.
    const currentMediaUrl = async (message: any): Promise<string | null> => {
        try {
            const attachmentId = resolvableAttachmentId(message);
            if (attachmentId) return (await resolveAttachmentUrl(attachmentId)).signedUrl;
            if (message?.media_bucket && message?.media_object_path) {
                return (await resolvePrivateFileUrl('message', message.id)).signedUrl;
            }
        } catch { /* fall back to the link already on screen */ }
        return typeof message?._resolvedMediaUrl === 'string' ? message._resolvedMediaUrl : null;
    };

    const resolveAttachmentForAction = async (message: any) => {
        const presentation = resolveMessageAttachmentPresentation(message);
        if (!presentation.kind) return null;

        let signedUrl = await currentMediaUrl(message);
        if (!signedUrl) {
            if (presentation.legacyUrl) {
                signedUrl = presentation.legacyUrl;
            } else {
                const legacyMatch = resolveMessageContent(message).match(/^\[(?:imagen|video|audio)\]\s+([^\s]+)/i);
                signedUrl = legacyMatch?.[1] || null;
            }
        }

        if (!signedUrl) return null;
        const fallbackMimeType: Record<string, string> = {
            image: 'image/jpeg',
            video: 'video/mp4',
            audio: 'audio/m4a',
            document: 'application/octet-stream',
        };
        return {
            signedUrl,
            mimeType: presentation.mimeType || fallbackMimeType[presentation.kind],
            fileName: presentation.fileName || undefined,
            kind: presentation.kind,
        };
    };

    const runAttachmentAction = async (
        message: any,
        action: 'copy' | 'share' | 'save',
    ) => {
        if (isAttachmentActionBusy) return;
        setIsAttachmentActionBusy(true);
        try {
            const attachment = await resolveAttachmentForAction(message);
            if (!attachment) {
                Alert.alert('Archivo no disponible', 'No se pudo obtener el archivo. Comprueba tu conexión e inténtalo nuevamente.');
                return;
            }

            if (action === 'copy') {
                if (attachment.kind !== 'image') {
                    const textToCopy = resolveMessageContent(message).trim();
                    if (textToCopy) await Clipboard.setStringAsync(textToCopy);
                    else Alert.alert('No se puede copiar', 'Este tipo de archivo no tiene texto copiable.');
                } else {
                    await copyAttachmentImageAsync(attachment);
                }
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                return;
            }

            if (action === 'share') {
                await shareAttachmentAsync(attachment);
                return;
            }

            const savedDestination = await saveAttachmentForUserAsync(attachment);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Guardado', savedDestination === 'gallery'
                ? 'El archivo se guardó en la galería del dispositivo.'
                : 'El archivo se guardó en el dispositivo.');
        } catch (error) {
            console.warn('[Chat] Attachment action failed', {
                action,
                code: error && typeof error === 'object' && 'code' in error ? (error as any).code : 'unknown',
            });
            if (error && typeof error === 'object' && 'code' in error && (error as any).code === 'save_cancelled') {
                return;
            }
            Alert.alert('No se pudo completar', 'El archivo no pudo procesarse. Inténtalo nuevamente.');
        } finally {
            setIsAttachmentActionBusy(false);
        }
    };

    const forwardSelected = () => {
        if (selectedMessages.some((message) => !isForwardableMessage(message))) {
            Alert.alert(
                'No se puede reenviar esta selección',
                'Sólo se pueden reenviar mensajes confirmados, archivos adjuntos disponibles y mensajes no pertenecientes al sistema.'
            );
            return;
        }
        forwardingFromMenu.current = false;
        setForwardModalVisible(true);
    };

    const forwardToConversation = async (targetConversationId: string) => {
        if (isForwarding) return;
        const messagesToForward = orderMessagesForForward(selectedMessages);
        if (!messagesToForward.length) return;

        setIsForwarding(true);
        let sentCount = 0;
        try {
            for (const message of messagesToForward) {
                await apiClient.post(`/conversations/${conversationId}/messages/${message.id}/forward`, {
                    targetConversationId,
                    clientMessageId: createClientMessageId(),
                });
                sentCount += 1;
            }
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
            queryClient.invalidateQueries({ queryKey: ['conversation-messages', targetConversationId] });
            setForwardModalVisible(false);
            setMultiSelect([]);
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            Alert.alert('Reenviado', sentCount === 1 ? 'Mensaje reenviado.' : `${sentCount} mensajes reenviados.`);
        } catch (error) {
            console.warn('[Chat] Message forward rejected', {
                requested: messagesToForward.length,
                sent: sentCount,
                error: error instanceof Error ? error.message : 'unknown',
            });
            Alert.alert(
                'No se pudo completar',
                sentCount > 0
                    ? `Se reenviaron ${sentCount} de ${messagesToForward.length} mensajes.`
                    : 'No se reenvió ningún mensaje. Comprueba tu conexión e inténtalo nuevamente.'
            );
        } finally {
            setIsForwarding(false);
        }
    };

    // How much room the bars over the messages take.
    const [barsTop, setBarsTop] = useState(safeAreaInsets.top + 72);
    const [barsBottom, setBarsBottom] = useState(safeAreaInsets.bottom + 76);

    // ─── Rendering ───────────────────────────────────────────────────────────

    // Two neighbours from the same person, within three minutes and the same day.
    const joined = (a: any, b: any) => !!a && !!b && a.sender_id === b.sender_id
        && !resolveMessageMetadata(a)?.isSystem && !resolveMessageMetadata(b)?.isSystem
        && Math.abs(new Date(a.created_at).getTime() - new Date(b.created_at).getTime()) < 3 * 60_000
        && formatDateDivider(a.created_at) === formatDateDivider(b.created_at);

    const renderMessage = React.useCallback(({ item, index }: { item: any; index: number }) => {
        const showDate = index === messages.length - 1 ||
            formatDateDivider(item.created_at) !== formatDateDivider(messages[index + 1]?.created_at);

        // One view, not a fragment: on a phone the inverted list lays out a cell's
        // children from the bottom up, and the date ended below its messages.
        return (
            <View>
                {showDate && (
                    <View style={styles.dateDivider}>
                        <Text style={styles.dateDividerText}>{formatDateDivider(item.created_at)}</Text>
                    </View>
                )}
                {isGroupNotice(item) ? (
                    <View style={styles.dateDivider}>
                        <Text style={[styles.dateDividerText, styles.groupNotice]}>{resolveMessageContent(item)}</Text>
                    </View>
                ) : <MessageItemCard
                    item={item}
                    user={user}
                    isGroup={!!isGroup}
                    joinsAbove={joined(item, messages[index + 1])}
                    joinsBelow={joined(item, messages[index - 1])}
                    isNewest={index === 0}
                    isMultiSelecting={isMultiSelecting}
                    isSelected={selectedMessageIds.has(item.id)}
                    highlightedMsgId={highlightedMsgId}
                    found={foundTerm}
                    foundNow={foundId === item.id}
                    groupTasks={groupTasks}
                    groupParticipants={groupParticipants}
                    onPress={async (msg) => {
                        if (isMultiSelecting) { toggleSelect(msg.id); return; }
                        if (msg?.status === 'rejected_offline') {
                            Alert.alert('No se envió', '¿Qué quieres hacer con este mensaje?', [
                                { text: 'Volver', style: 'cancel' },
                                { text: 'Eliminar', style: 'destructive', onPress: () => discardPendingMessage(msg.id) },
                                { text: 'Reintentar', onPress: () => retryPendingMessage(msg.id) },
                            ]);
                            return;
                        }
                        const messageMeta = resolveMessageMetadata(msg);
                        if (msg?._isSuggestionTap || messageMeta.suggestedTask) {
                            const suggestion = messageMeta.suggestedTask;
                            if (!suggestion) return;
                            setSuggestionData({
                                ...suggestion,
                                messageId: msg.id,
                                assignedToUserId: suggestion.assignedToUserId || user?.id,
                            });
                            setSuggestionModalVisible(true);
                            return;
                        }
                        if (msg?._resolvedMediaUrl) {
                            // Canonical attachment MIME lives at msg.attachment.mimeType
                            // (see messageCompat.ts toLegacyMessageListShape) for server-
                            // confirmed messages; the offline queue mapping in
                            // useChatMessages.ts additionally mirrors it under
                            // meta.attachment.mimeType before the message round-trips.
                            // Reading only meta.attachment here made every confirmed
                            // attachment (image included) fall through to
                            // Linking.openURL on the raw signed Storage URL instead of
                            // the in-app viewer — masked for images (Safari renders a
                            // JPEG fine) but visibly broken for video.
                            const mimeType = msg?.attachment?.mimeType || msg?.meta?.attachment?.mimeType || '';
                            const mediaUrl = (await currentMediaUrl(msg)) ?? msg._resolvedMediaUrl;
                            const presentation = resolveMediaTapPresentation(mediaUrl, mimeType);
                            if (presentation.kind === 'image') {
                                setViewerMedia({ url: presentation.url, type: 'image' });
                            } else if (presentation.kind === 'video') {
                                setViewerMedia({ url: presentation.url, type: 'video' });
                            } else {
                                Linking.openURL(presentation.url);
                            }
                            return;
                        }
                        const t = msg.text || '';
                        if (t.startsWith('[imagen]')) setViewerMedia({ url: t.slice(8), type: 'image' });
                        else if (t.startsWith('[video]')) setViewerMedia({ url: t.slice(7), type: 'video' });
                        else if (t.startsWith('[document=')) Linking.openURL(t.match(/\](.*)$/)?.[1] || '');
                    }}
                    onLongPress={(msg) => {
                        if (isMultiSelecting) { toggleSelect(msg.id); return; }
                        setSelectedMsg(msg);
                        Animated.spring(menuAnim, { toValue: 0, useNativeDriver: true }).start();
                    }}
                    onToggleSelect={toggleSelect}
                    onSwipeLeft={setReplyingToMsg}
                    onViewReactions={setViewingReactionsMsg}
                    onAvatarPress={(url) => setViewerMedia({ url, type: 'image' })}
                    formatTime={formatTime}
                    avatarColor={avatarColor}
                    swipeableRowRefs={swipeableRowRefs}
                    conversationMode={conversationMode}
                    activeCommitmentId={activeOperationCommitment?.id || null}
                />}
            </View>
        );
    }, [activeOperationCommitment?.id, conversationMode, discardPendingMessage, groupParticipants, groupTasks, highlightedMsgId, isGroup, isMultiSelecting, menuAnim, messages, retryPendingMessage, foundId, foundTerm, selectedMessageIds, swipeableRowRefs, toggleSelect, user]);

    // The line under the name says what is happening right now.
    const isOtherOnline = !isGroup && !isSelf && !!otherUser?.last_seen
        && Date.now() - new Date(otherUser.last_seen).getTime() < 5 * 60 * 1000;
    const headerSubtitle = activeTypers.length > 0
        ? (remoteRecorder ? 'grabando audio…' : 'escribiendo…')
        : isSelf ? 'Solo tú' : isGroup ? 'Grupo' : isOtherOnline ? 'en línea' : null;

    const taskHistoryParams = {
        conversationId,
        isGroup: !!isGroup,
        title: isSelf ? 'Para mí' : (isGroup ? groupMetadata?.name : otherUser?.full_name?.split(' ')[0]),
    };

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <GlassBackdrop>
            <StatusBar barStyle={currentLook() === 'dark' ? 'light-content' : 'dark-content'} />
            <KeyboardAvoidingView
                behavior={getChatKeyboardBehavior(Platform.OS)}
                style={styles.container}
                keyboardVerticalOffset={getChatKeyboardOffset(Platform.OS, safeAreaInsets.bottom)}
            >

                <AISuggestionModal
                    visible={suggestionModalVisible}
                    suggestionData={suggestionData}
                    user={user}
                    isGroup={!!isGroup}
                    groupParticipants={groupParticipants}
                    onClose={() => setSuggestionModalVisible(false)}
                    onUpdateData={setSuggestionData}
                    onConfirm={async () => {
                        try {
                            // The server only accepts its own field names and
                            // silently drops the rest, so the suggestion's
                            // camelCase date and assignee are mapped here.
                            const payload = {
                                title: suggestionData.title,
                                type: suggestionData.type === 'meeting' ? 'meeting' : 'task',
                                due_at: suggestionData.dueAt || null,
                                assigned_to_user_id: suggestionData.assignedToUserId || null,
                                conversation_id: conversationId,
                                message_id: suggestionData.messageId,
                                source_kind: suggestionData.messageId ? 'ai_suggestion' : 'manual',
                            };
                            if (isSelf) {
                                await createCommitment(payload);
                            } else {
                                await createSharedProposal(payload);
                            }
                            queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
                            setSuggestionModalVisible(false);
                        } catch (error) {
                            console.warn('[Commitment] Confirmation failed', {
                                message: error instanceof Error ? error.message : 'unknown',
                            });
                            Alert.alert(
                                'No se pudo crear el compromiso',
                                isSelf
                                    ? 'El compromiso no fue guardado. Revisa los datos e inténtalo nuevamente.'
                                    : 'La propuesta no fue enviada. Revisa los datos e inténtalo nuevamente.'
                            );
                        }
                    }}
                    avatarColor={avatarColor}
                />

                {/* Messages slide under the bars and melt away there. */}
                <GlassStage over={<>
                    <EdgeCover edge="top" middle={safeAreaInsets.top + 34} end={barsTop} />
                    <EdgeCover edge="bottom" middle={safeAreaInsets.bottom + 36} end={barsBottom} />
                    <View pointerEvents="box-none" style={styles.barsTop} onLayout={(e) => setBarsTop(Math.round(e.nativeEvent.layout.height))}>
            {isMultiSelecting ? (
                <SelectionBar
                    count={multiSelect.length}
                    canDelete={canDeleteSelection && !isDeleting}
                    onCancel={cancelMultiSelect}
                    onForward={forwardSelected}
                    onDelete={deleteSelected}
                />
            ) : search.open ? (
                <ChatSearchField query={search.query} onChange={search.setQuery} onClose={search.close} />
            ) : <ChatHeader
                chatTitle={isSelf ? 'Para mí' : (isGroup ? groupMetadata?.name : otherUser?.full_name)}
                subtitle={headerSubtitle}
                online={isOtherOnline}
                avatarUrl={isGroup ? groupMetadata?.avatar_url : otherUser?.avatar_url}
                profileId={!isGroup && !isSelf ? otherUser?.id : undefined}
                isGroup={!!isGroup}
                isSelf={!!isSelf}
                onBack={() => navigation.goBack()}
                onInfo={() => navigation.navigate('ChatInfo', { conversationId, otherUser, isGroup: !!isGroup, isSelf: !!isSelf, mode: conversationMode })}
                onSummary={handleSummarize}
                summarizing={isSummarizing}
                onVoiceCall={isSelf ? undefined : () => navigation.navigate('Call', { conversationId, otherUser, isGroup: !!isGroup, groupName: groupMetadata?.name, type: 'voice' })}
                onVideoCall={isSelf ? undefined : () => navigation.navigate('Call', { conversationId, otherUser, isGroup: !!isGroup, groupName: groupMetadata?.name, type: 'video' })}
                onAvatarPress={(url) => setViewerMedia({ url, type: 'image' })}
            />}
            {!search.open && <CommitmentsStrip
                items={groupTasks}
                userId={user?.id}
                onPress={() => navigation.navigate('TaskHistory', taskHistoryParams)}
            />}
                    {/* One notice at a time: Vorian's waits until no commitment does. */}
                    {!search.open && awaitingMyAnswer(groupTasks, user?.id) === 0 && (
                        <PingActivityCard
                            conversationId={conversationId}
                            onOpen={() => openVorian()}
                        />
                    )}
                    {conversationMode === 'operation' && (
                        <OperationPanel
                            loading={isOperationStateLoading}
                            activeCommitment={activeOperationCommitment}
                            pinnedMessage={operationState?.pinnedMessage}
                            checklists={operationState?.checklists || []}
                            checklist={operationState?.activeChecklist}
                            openTasksCount={openOperationTasks.length}
                            onOpenPinnedMessage={scrollToMessage}
                            onClearPinnedMessage={handleClearPinnedMessage}
                            onToggleChecklistItem={(itemId, result) => toggleChecklistItem({ id: itemId, result })}
                            onCommitmentAction={handleOperationAction}
                            onClearActiveCommitment={handleClearActiveCommitment}
                            pendingAction={pendingOperationAction}
                            feedbackMessage={operationFeedback || locationFeedback}
                        />
                    )}

                            {isMessagesError && messages.length > 0 && (
                                <View style={styles.messageLoadWarning}>
                                    <Text style={styles.messageLoadWarningText}>No se pudo actualizar el chat.</Text>
                                    <TouchableOpacity
                                        onPress={() => { void retryMessages(); }}
                                        disabled={isMessagesFetching}
                                        accessibilityRole="button"
                                        accessibilityLabel="Reintentar actualizar mensajes"
                                    >
                                        <Text style={styles.messageLoadRetry}>{isMessagesFetching ? 'Reintentando…' : 'Reintentar'}</Text>
                                    </TouchableOpacity>
                                </View>
                            )}
                    </View>
                    <View pointerEvents="box-none" style={styles.barsBottom} onLayout={(e) => setBarsBottom(Math.round(e.nativeEvent.layout.height))}>
                {activeTypers.length > 0 && (
                    <LiveActivityBubble
                        names={(remoteRecorder ? activeTypers.filter((t) => t.isRecording) : activeTypers).map((t) => t.name)}
                        recording={!!remoteRecorder}
                        elapsed={remoteRecorder ? formatRecordingDuration(
                            Math.max(0, activityClock - (remoteRecorder.recordingStartedAt || activityClock))
                        ) : ''}
                        showNames={!!isGroup}
                    />
                )}

                {isGroup && mentionQuery !== null && (
                    <MentionPopup participants={filteredMentionParticipants} onSelect={handleSelectMention} />
                )}

                {replyingToMsg && (
                    <Glass style={styles.replyPreview} frost>
                        <View style={styles.replyPreviewContent}>
                            <Text style={styles.replyPreviewName} numberOfLines={1}>
                                {replyingToMsg.profiles?.full_name || replyingToMsg.profiles?.email?.split('@')[0] || 'Usuario'}
                            </Text>
                            <Text style={styles.replyPreviewText} numberOfLines={1}>
                                {replyingToMsg.text}
                            </Text>
                        </View>
                        <TouchableOpacity onPress={() => setReplyingToMsg(null)}>
                            <Ionicons name="close-circle" size={20} color={colors.textFaint} />
                        </TouchableOpacity>
                    </Glass>
                )}

                {(isSending || isPendingCommitment || isPendingSharedProposal || sendingMedia) && (
                    <View style={styles.sendStatusBar}>
                        <ActivityIndicator size="small" color={colors.textFaint} />
                        <Text style={styles.sendStatusText}>
                            {sendingMedia
                                ? 'Subiendo archivo...'
                                : (isPendingCommitment || isPendingSharedProposal)
                                    ? (isSelf ? 'Creando compromiso...' : 'Enviando propuesta...')
                                    : 'Enviando mensaje...'}
                        </Text>
                    </View>
                )}

{search.open ? (
                    <ChatSearchSteps
                        status={search.status}
                        canOlder={search.canOlder}
                        canNewer={search.canNewer}
                        onOlder={search.older}
                        onNewer={search.newer}
                        onRetry={search.failed ? () => { void search.retry(); } : undefined}
                    />
                ) : chatBlocked ? (
                    <View style={[styles.blockedBar, { paddingBottom: Math.max(safeAreaInsets.bottom, 12) }]}>
                        <Ionicons name="hand-left-outline" size={18} color={colors.textSoft} />
                        <Text style={styles.blockedText}>
                            {chatBlock?.blockedByMe
                                ? 'Bloqueaste a esta persona. Desbloquéala en Info del chat para volver a escribirle.'
                                : 'No puedes enviar mensajes a este chat.'}
                        </Text>
                    </View>
                ) : (
                                <ChatInput
                        ref={chatInputRef}
                        text={text}
                        onTextChange={handleTextChange}
                        onSend={handleSend}
                        isSelf={!!isSelf}
                        isPending={isSending || isPendingCommitment || isPendingSharedProposal}
                        sendingMedia={sendingMedia}
                        recordingUri={recordingUri}
                        isRecording={isRecording}
                        recordingDurationMs={recordingDurationMs}
                        onOpenAttachments={prewarmAppConfig}
                        onTakePhoto={() => void openCamera('photo')}
                        onPickGallery={() => void openGallery()}
                        onRecordVideo={() => void openCamera('video')}
                        onPickDocument={() => void openDocumentPicker()}
                        onShareLocation={handleShareLocation}
                        onCreateCommitment={startNewCommitment}
                        onStartRecording={startRecording}
                        onStopRecording={stopRecording}
                        onCancelAudio={cancelAudio}
                        onUploadAudio={uploadAudio}
                        onFocus={() => {
                            setTimeout(() => {
                                listRef.current?.scrollToOffset({ offset: 0, animated: true });
                            }, 120);
                        }}
                    />
                )}


                    </View>
                </>}>
                <View style={styles.chatBg}>
                    {isMessagesLoading && messages.length === 0 ? (
                        <ActivityIndicator style={{ marginTop: barsTop + 40 }} size="large" color={colors.accentBright} />
                    ) : isMessagesError && messages.length === 0 ? (
                        <View style={styles.messageLoadError}>
                            <Text style={styles.messageLoadErrorText}>No se pudieron cargar los mensajes.</Text>
                            <TouchableOpacity
                                onPress={() => { void retryMessages(); }}
                                disabled={isMessagesFetching}
                                accessibilityRole="button"
                                accessibilityLabel="Reintentar cargar mensajes"
                            >
                                {isMessagesFetching ? (
                                    <ActivityIndicator size="small" color={colors.accentBright} />
                                ) : (
                                    <Text style={styles.messageLoadRetry}>Reintentar</Text>
                                )}
                            </TouchableOpacity>
                        </View>
                    ) : (
                        <>
                            <ChatScrollProvider value={bubbleSky}>
                            <Reanimated.FlatList
                                ref={listRef}
                                data={messages}
                                inverted
                                onScroll={onChatScroll}
                                scrollEventThrottle={16}
                                // A new message moves the rest without any scrolling.
                                onContentSizeChange={() => { chatMoves.value += 1; }}
                                onLayout={() => { chatMoves.value += 1; }}
                                keyExtractor={(item) => item.id}
                                renderItem={renderMessage}
                                onEndReached={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
                                onEndReachedThreshold={0.3}
                                // A screenful; the rest comes right after, already out of sight.
                                initialNumToRender={12}
                                maxToRenderPerBatch={8}
                                windowSize={10}
                                removeClippedSubviews={Platform.OS === 'android'}
                                keyboardShouldPersistTaps="handled"
                                keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
                                onScrollBeginDrag={stopReaching}
                                onScrollToIndexFailed={(info) => listRef.current?.scrollToOffset({
                                    offset: Math.max(0, info.averageItemLength * info.index),
                                    animated: false,
                                })}
                                ListFooterComponent={() => isFetchingNextPage ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
                                // Upside down: its top is the bottom of the screen.
                                contentContainerStyle={{ paddingTop: barsBottom + 10, paddingBottom: barsTop + 10, paddingHorizontal: 12 }}
                            />
                            </ChatScrollProvider>
                        </>
                    )}
                </View>
                </GlassStage>

                <LocationConfirmModal
                    visible={!!(pendingLocation || locationLoading || locationError)}
                    location={pendingLocation}
                    loading={locationLoading}
                    error={locationError}
                    onConfirm={confirmShareLocation}
                    onCancel={cancelShareLocation}
                />


                {/* Media Viewer Modal */}
                <Modal visible={!!viewerMedia} transparent animationType="fade" onRequestClose={() => setViewerMedia(null)}>
                    <View style={styles.viewerBackdrop}>
                        {viewerMedia?.type === 'video' ? (
                            <VideoView player={viewerVideoPlayer} style={styles.viewerImage} nativeControls contentFit="contain" />
                        ) : (
                            <TouchableOpacity style={{ flex: 1, width: '100%' }} activeOpacity={1} onPress={() => setViewerMedia(null)}>
                                <CachedImage uri={viewerMedia?.url || ''} style={styles.viewerImage} contentFit="contain" />
                            </TouchableOpacity>
                        )}
                        <TouchableOpacity style={styles.viewerClose} onPress={() => setViewerMedia(null)}>
                            <Ionicons name="close-circle" size={36} color={colors.onAccent} />
                        </TouchableOpacity>
                    </View>
                </Modal>

                {/* Canonical pre-send video preview — camera and gallery both
                    feed the same LocalMediaDraft here. Cancel discards the
                    draft with zero writes; Send performs exactly one upload
                    attempt via sendMediaDraft. */}
                <Modal visible={!!videoDraft} transparent animationType="fade" onRequestClose={cancelVideoDraft}>
                    <View style={styles.viewerBackdrop}>
                        <VideoView player={draftVideoPlayer} style={styles.viewerImage} nativeControls contentFit="contain" />
                        <View style={styles.draftActionsBar}>
                            <TouchableOpacity
                                style={[styles.draftActionBtn, styles.draftCancelBtn]}
                                onPress={cancelVideoDraft}
                                disabled={sendingMedia}
                            >
                                <Ionicons name="close" size={20} color={colors.onAccent} />
                                <Text style={styles.draftActionText}>Cancelar</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                                style={[styles.draftActionBtn, styles.draftSendBtn]}
                                onPress={confirmVideoDraft}
                                disabled={sendingMedia}
                            >
                                <Ionicons name="send" size={18} color={colors.onAccent} />
                                <Text style={styles.draftActionText}>{sendingMedia ? 'Enviando...' : 'Enviar'}</Text>
                            </TouchableOpacity>
                        </View>
                    </View>
                </Modal>

                <SummaryModal
                    summary={summary}
                    loading={isSummarizing}
                    onClose={closeSummary}
                    commitments={groupTasks}
                    currentUserId={user?.id}
                    onOpenCommitments={() => {
                        setSummary(null);
                        navigation.navigate('TaskHistory', taskHistoryParams);
                    }}
                    onAskPing={() => {
                        setSummary(null);
                        openVorian();
                    }}
                    onReport={() => {
                        const excerpt = summary?.text || '';
                        setSummary(null);
                        setReportTarget({ kind: 'assistant', excerpt: excerpt || 'Resumen del chat', conversationId });
                    }}
                />

                <MessageActionsModal
                    visible={!!selectedMsg}
                    menuAnim={menuAnim}
                    canPin={conversationMode === 'operation'}
                    isPinned={pinnedMessageId === selectedMsg?.id}
                    isOwnMessage={selectedMsg?.sender_id === user?.id}
                    isAttachment={Boolean(resolveMessageAttachmentPresentation(selectedMsg).kind)}
                    attachmentKind={resolveMessageAttachmentPresentation(selectedMsg).kind}
                    onClose={() => setSelectedMsg(null)}
                    onReact={(emoji) => {
                        reactToMessage({ messageId: selectedMsg.id, emoji });
                        setSelectedMsg(null);
                    }}
                    onReply={() => {
                        setReplyingToMsg(selectedMsg);
                        setSelectedMsg(null);
                    }}
                    onForward={() => {
                        const message = selectedMsg;
                        setSelectedMsg(null);
                        if (!message || !isForwardableMessage(message)) {
                            Alert.alert(
                                'No se puede reenviar',
                                'Este mensaje todavía no está disponible para reenviar.',
                            );
                            return;
                        }
                        forwardingFromMenu.current = true;
                        setMultiSelect([message.id]);
                        setForwardModalVisible(true);
                    }}
                    onCopy={async () => {
                        const message = selectedMsg;
                        if (!message) return;
                        if (resolveMessageAttachmentPresentation(message).kind) {
                            setSelectedMsg(null);
                            await runAttachmentAction(message, 'copy');
                            return;
                        }
                        if (selectedMsg?.text) {
                            await Clipboard.setStringAsync(selectedMsg.text);
                            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                        } else {
                            const textToCopy = resolveMessageContent(message);
                            if (textToCopy) {
                                await Clipboard.setStringAsync(textToCopy);
                                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                            }
                        }
                        setSelectedMsg(null);
                    }}
                    onShare={() => {
                        const message = selectedMsg;
                        setSelectedMsg(null);
                        if (message) void runAttachmentAction(message, 'share');
                    }}
                    onSave={() => {
                        const message = selectedMsg;
                        setSelectedMsg(null);
                        if (message) void runAttachmentAction(message, 'save');
                    }}
                    onToggleSelect={() => {
                        toggleSelect(selectedMsg.id);
                        setSelectedMsg(null);
                    }}
                    onTogglePin={() => {
                        const nextPinnedId = pinnedMessageId === selectedMsg?.id ? null : selectedMsg?.id;
                        setPinnedMessage(nextPinnedId);
                        setSelectedMsg(null);
                    }}
                    onReport={isConfirmedMessageId(selectedMsg?.id) ? () => {
                        const message = selectedMsg;
                        setSelectedMsg(null);
                        setReportTarget({
                            kind: 'message',
                            conversationId,
                            messageId: message.id,
                            name: message.profiles?.full_name || null,
                        });
                    } : undefined}
                    onDelete={() => {
                        const message = selectedMsg;
                        setSelectedMsg(null);
                        if (!canDeleteMessages([message], user?.id)) {
                            Alert.alert('No se puede eliminar', 'El mensaje todavía no fue confirmado o no te pertenece.');
                            return;
                        }
                        confirmDelete([message.id]);
                    }}
                />

                <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />

                <ForwardMessagesModal
                    visible={forwardModalVisible}
                    conversations={conversationsData?.conversations || []}
                    currentConversationId={conversationId}
                    selectedCount={selectedMessages.length}
                    isForwarding={isForwarding}
                    onClose={() => {
                        if (isForwarding) return;
                        setForwardModalVisible(false);
                        if (forwardingFromMenu.current) setMultiSelect([]);
                    }}
                    onSelectConversation={forwardToConversation}
                />

                <ReactionsModal
                    visible={!!viewingReactionsMsg}
                    reactions={reactionGroups}
                    onClose={() => setViewingReactionsMsg(null)}
                />
            </KeyboardAvoidingView>
            </GlassBackdrop>
        </GestureHandlerRootView>
    );
}

const styles = themed(() => StyleSheet.create({
    container: { flex: 1 },
    chatBg: { flex: 1 },
    barsTop: { position: 'absolute', top: 0, left: 0, right: 0 },
    barsBottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
    messageLoadError: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: space.xxl,
        gap: space.md,
    },
    messageLoadErrorText: { fontFamily: fonts.regular, color: colors.textSoft, textAlign: 'center', fontSize: 14 },
    messageLoadWarning: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
        paddingHorizontal: space.md,
        paddingVertical: 7,
        backgroundColor: colors.surfaceSolid,
        marginHorizontal: space.sm + 2, marginTop: space.sm, borderRadius: radius.full,
    },
    messageLoadWarningText: { fontFamily: fonts.regular, color: colors.textSoft, fontSize: 12 },
    messageLoadRetry: { fontFamily: fonts.semibold, color: colors.accentBright, fontSize: 13 },
    dateDivider: { alignItems: 'center', marginVertical: space.sm + 2 },
    dateDividerText: {
        fontFamily: fonts.medium,
        backgroundColor: colors.bubbleThem,
        borderWidth: 1,
        borderColor: colors.bubbleEdge,
        color: colors.textSoft,
        fontSize: 12,
        paddingHorizontal: space.md,
        paddingVertical: 4,
        borderRadius: 13,
        overflow: 'hidden',
    },
    groupNotice: { marginHorizontal: space.xl, textAlign: 'center' },
    viewerBackdrop: { flex: 1, backgroundColor: night.ink, justifyContent: 'center', alignItems: 'center' },
    viewerImage: { width: '100%', height: '100%' },
    viewerClose: { position: 'absolute', top: 50, right: 20 },
    draftActionsBar: {
        position: 'absolute', bottom: 40, left: 24, right: 24,
        flexDirection: 'row', justifyContent: 'space-between', gap: space.lg,
    },
    draftActionBtn: {
        flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        paddingVertical: 14, borderRadius: radius.full, gap: space.sm,
    },
    draftCancelBtn: { backgroundColor: colors.glassRaised },
    draftSendBtn: { backgroundColor: colors.accent },
    draftActionText: { fontFamily: fonts.semibold, color: colors.onAccent, fontSize: 15 },
    replyPreview: {
        flexDirection: 'row',
        alignItems: 'center',
        marginHorizontal: space.sm + 2,
        marginTop: space.xs,
        paddingHorizontal: space.md + 2,
        paddingVertical: 10,
        borderRadius: radius.md,
    },
    replyPreviewContent: { flex: 1, borderLeftWidth: 3, borderLeftColor: colors.accentBright, paddingLeft: 10 },
    replyPreviewName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accentBright, marginBottom: 2 },
    replyPreviewText: { fontFamily: fonts.regular, fontSize: 13, color: colors.textSoft },
    sendStatusBar: {
        alignSelf: 'center', borderRadius: radius.full, backgroundColor: colors.surfaceSolid, marginBottom: space.xs,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: 15,
        paddingVertical: 6,
    },
    sendStatusText: { fontFamily: fonts.medium, fontSize: 12, color: colors.textFaint },
    blockedBar: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingTop: 14, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.glassBorder, backgroundColor: colors.surfaceSolid },
    blockedText: { flex: 1, fontFamily: fonts.medium, fontSize: 13.5, lineHeight: 19, color: colors.textSoft },
}));
