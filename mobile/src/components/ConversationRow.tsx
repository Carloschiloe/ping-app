import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { CachedImage } from '../design/CachedImage';
// `Pressable` from react-native-gesture-handler (not core react-native) — this row lives
// inside a `Swipeable`, whose pan/tap recognition runs entirely on RNGH's native gesture
// manager. Core RN's touchables use the legacy JS responder system, a separate,
// uncoordinated touch pipeline; nesting them inside Swipeable's gesture tree makes the
// swipe gesture intermittently fail to activate. RNGH's Pressable is accounted for by the
// same manager Swipeable uses, removing the dual-system race entirely.
import { Pressable } from 'react-native-gesture-handler';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { deriveIsGroup, deriveIsSelf } from '../utils/conversationCompat';
import { resolveMessageMetadata } from '../utils/messageCompat';
import {
    getFreshProfileAvatarUrl,
    useProfileAvatarUrl,
} from '../hooks/useProfileAvatarUrl';
import { DeliveryTicks } from './chat/DeliveryTicks';
import { deliveryStateOf } from '../utils/deliveryState';
import { colors, gradients, radius, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import { Glass } from '../design/Glass';
import { avatarGradient } from '../design/ScreenHeader';
import { groupInitialsOf, initialsOf } from '../utils/initials';
import { messagePreview } from '../utils/messagePreview';
import { useDraftText } from '../utils/chatDrafts';

const AVATAR_SIZE = 52;

type ConversationRowProps = {
    item: any;
    userId?: string;
    typingUsers: Record<string, { name: string; isRecording: boolean }[]>;
    onPress: () => void;
    onAvatarPress?: (url: string) => void;
    formatTime: (iso: string) => string;
    isOnline: (lastSeen?: string) => boolean;
    pinned?: boolean;
    previewOverride?: string;
};

export const ConversationRow = React.memo(function ConversationRow({ item, userId, typingUsers, onPress, onAvatarPress, formatTime, isOnline, pinned = false, previewOverride }: ConversationRowProps) {
    const isGroup = deriveIsGroup(item);
    const isSelf = deriveIsSelf(item);
    const otherUser = item.otherUser;
    const groupMeta = item.groupMetadata;
    const lastMsg = item.lastMessage;
    const isSystem = resolveMessageMetadata(lastMsg)?.isSystem;
    const isByMe = lastMsg && lastMsg.sender_id === userId;
    const unreadCount = item.unreadCount || 0;
    // isUnread drives visual weight and includes the manual "mark as unread"
    // preference; the numeric badge stays keyed to unreadCount alone so a
    // manually-flagged, fully-read conversation never shows a fabricated count.
    const isUnread = unreadCount > 0 || !!item.manuallyUnread;
    const typers = typingUsers[item.id] || [];
    const isTyping = typers.length > 0;
    const isOperation = item.mode === 'operation';

    let displayName = 'Chat';
    let initials = '?';
    let avatarUrl: string | null = null;
    let online = false;

    if (isSelf) {
        displayName = 'Para mí';
        initials = 'PM';
    } else if (isGroup && groupMeta) {
        displayName = groupMeta.name;
        avatarUrl = groupMeta.avatar_url;
        initials = groupInitialsOf(groupMeta.name);
    } else if (otherUser) {
        displayName = otherUser.full_name || otherUser.email?.split('@')[0] || 'Usuario';
        avatarUrl = otherUser.avatar_url;
        online = isOnline(otherUser.last_seen);
        initials = initialsOf(otherUser.full_name, otherUser.email);
    }

    const resolvedAvatarUrl = useProfileAvatarUrl(
        !isSelf && !isGroup ? otherUser?.id : null,
        avatarUrl
    );
    // In a group, who said it matters as much as what was said.
    const senderName = isGroup && !isByMe && !isSystem
        ? groupMeta?.participants?.find((p: any) => p?.id === lastMsg?.sender_id)?.full_name?.trim().split(/\s+/)[0]
        : null;
    const groupSender = senderName ? `${senderName}: ` : '';
    const draft = useDraftText(item.id);
    const showDraft = !!draft && !isTyping && !isUnread;
    const preview = showDraft ? `Borrador: ${draft.trim().replace(/\s+/g, ' ')}` : previewOverride ?? (isTyping
        ? (typers[0].isRecording ? 'Grabando audio…' : 'Escribiendo…')
        : (lastMsg && !isSystem ? `${groupSender}${messagePreview(lastMsg)}` : 'Sin mensajes aún'));
    // A screen reader hears what the row shows, not only the name.
    const spoken = [
        pinned ? 'Para mí, conversación fijada' : `Abrir conversación con ${displayName}`,
        unreadCount > 0 ? `${unreadCount} sin leer` : isUnread ? 'sin leer' : null,
        preview,
        lastMsg ? formatTime(lastMsg.created_at) : null,
    ].filter(Boolean).join(', ');

    const press = useSharedValue(0);
    // Read here: an animation keeps its own frozen copy of whatever it uses.
    const pressed = colors.glassPressed;
    const pressStyle = useAnimatedStyle(() => ({
        transform: [{ scale: 1 - press.value * 0.02 }],
        backgroundColor: interpolateColor(press.value, [0, 1], ['rgba(255,255,255,0)', pressed]),
    }));

    const ticks = (() => {
        if (showDraft || isTyping || !isByMe || !lastMsg) return null;
        if (lastMsg.status === 'pending_offline') return <Ionicons name="time-outline" size={15} color={colors.textFaint} style={styles.tickGap} />;
        return <View style={styles.tickGap}><DeliveryTicks state={deliveryStateOf(lastMsg)} onList /></View>;
    })();

    return (
        <Pressable
            onPress={onPress}
            onPressIn={() => { press.value = withSpring(1, { damping: 20 }); }}
            onPressOut={() => { press.value = withSpring(0, { damping: 20 }); }}
            accessibilityRole="button"
            accessibilityLabel={spoken}
        >
            <Animated.View style={[styles.row, pressStyle]}>
                {isUnread && <View pointerEvents="none" style={styles.pane}><Glass style={styles.paneGlass} tint={colors.glassTintLight} /></View>}
                <Pressable
                    style={styles.avatarWrap}
                    onPress={async () => {
                        const freshUrl = await getFreshProfileAvatarUrl(
                            !isSelf && !isGroup ? otherUser?.id : null,
                            avatarUrl
                        );
                        if (freshUrl) onAvatarPress?.(freshUrl);
                    }}
                    disabled={!resolvedAvatarUrl}
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Ver foto de perfil"
                >
                    <View style={[styles.avatar, isOperation && styles.avatarOperation]}>
                        {resolvedAvatarUrl ? (
                            <CachedImage uri={resolvedAvatarUrl} style={styles.avatarImage} />
                        ) : (
                            <LinearGradient colors={avatarGradient(displayName)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatarFill}>
                                {isSelf
                                    ? <Ionicons name="bookmark" size={20} color={colors.avatarIcon} />
                                    : <Text style={styles.avatarText}>{initials}</Text>}
                            </LinearGradient>
                        )}
                    </View>
                    {online && <View style={styles.onlineDot} />}
                </Pressable>

                <View style={styles.info}>
                    <View style={styles.topRow}>
                        <View style={styles.nameRow}>
                            <Text style={[styles.name, isUnread && styles.nameUnread]} numberOfLines={1}>{displayName}</Text>
                        </View>
                        {lastMsg && <Text style={[styles.time, isUnread && styles.timeUnread]}>{formatTime(lastMsg.created_at)}</Text>}
                    </View>
                    <View style={styles.bottomRow}>
                        <View style={styles.previewWrap}>
                            {ticks}
                            <Text style={[styles.preview, isUnread && styles.previewUnread, isTyping && styles.previewTyping]} numberOfLines={1}>{preview}</Text>
                        </View>
                        {unreadCount > 0 ? (
                            <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.badge}>
                                <Text style={styles.badgeText}>{unreadCount > 99 ? '99+' : unreadCount}</Text>
                            </LinearGradient>
                        ) : isUnread ? <View style={styles.unreadDot} /> : null}
                    </View>
                </View>
            </Animated.View>
        </Pressable>
    );
});

const styles = themed(() => StyleSheet.create({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: space.xl,
        paddingVertical: 8,
        gap: 14,
    },
    // What waits to be read stands out on its own pane of glass.
    pane: { position: 'absolute', left: 10, right: 10, top: 2, bottom: 2 },
    paneGlass: { flex: 1, borderRadius: 26 },
    avatarWrap: { position: 'relative' },
    avatar: { width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, overflow: 'hidden' },
    avatarOperation: { borderWidth: 1.5, borderColor: colors.accent },
    avatarFill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    avatarImage: { width: '100%', height: '100%' },
    avatarText: { fontFamily: fonts.bold, fontSize: 17, color: colors.avatarInk, letterSpacing: 0.5 },
    onlineDot: {
        position: 'absolute', right: 0, bottom: 0,
        width: 14, height: 14, borderRadius: 7,
        backgroundColor: colors.online, borderWidth: 2.5, borderColor: colors.ink,
    },
    info: {
        flex: 1,
        paddingVertical: 2,
    },
    topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 },
    nameRow: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: space.sm },
    name: { fontFamily: fonts.semibold, fontSize: 16, color: colors.text, flexShrink: 1, letterSpacing: -0.2 },
    nameUnread: { fontFamily: fonts.bold },
    time: { fontFamily: fonts.medium, fontSize: 13, color: colors.textFaint },
    timeUnread: { fontFamily: fonts.semibold, color: colors.accentBright },
    bottomRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    previewWrap: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: space.md },
    tickGap: { marginRight: 5 },
    preview: { fontFamily: fonts.regular, fontSize: 14.5, color: colors.textFaint, flexShrink: 1 },
    previewUnread: { fontFamily: fonts.medium, color: colors.text },
    previewTyping: { fontFamily: fonts.semibold, color: colors.accentBright },
    badge: { minWidth: 22, height: 22, borderRadius: radius.full, paddingHorizontal: 7, alignItems: 'center', justifyContent: 'center' },
    badgeText: { fontFamily: fonts.bold, fontSize: 11.5, color: colors.onAccent },
    unreadDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
}));
