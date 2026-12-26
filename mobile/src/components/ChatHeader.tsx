import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { CachedImage } from '../design/CachedImage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { PingOrb } from '../design/PingOrb';
import { Glass } from '../design/Glass';
import { avatarGradient } from '../design/ScreenHeader';
import { groupInitialsOf, initialsOf } from '../utils/initials';
import { colors, space, themed } from '../design/tokens';
import { fonts } from '../design/typography';
import {
    getFreshProfileAvatarUrl,
    useProfileAvatarUrl,
} from '../hooks/useProfileAvatarUrl';

// The round buttons stay small next to the name; the finger gets more room.
const CALL_SLOP = { top: 8, bottom: 8, left: 3, right: 3 };

interface ChatHeaderProps {
    chatTitle: string;
    subtitle?: string | null;
    online?: boolean;
    avatarUrl?: string;
    profileId?: string;
    isGroup: boolean;
    isSelf?: boolean;
    onBack: () => void;
    onInfo: () => void;
    onSummary: () => void;
    summarizing?: boolean;
    onVoiceCall?: () => void;
    onVideoCall?: () => void;
    onAvatarPress?: (url: string) => void;
}

// The conversation's frosted top bar: back, photo, name with a live status
// line; on the right the calls and Ping's orb, last, the same place it has
// in Hoy. The orb sums the conversation up; the name opens the chat's info.
export const ChatHeader: React.FC<ChatHeaderProps> = ({
    chatTitle,
    subtitle,
    online = false,
    avatarUrl,
    profileId,
    isGroup,
    isSelf = false,
    onBack,
    onInfo,
    onSummary,
    summarizing = false,
    onVoiceCall,
    onVideoCall,
    onAvatarPress,
}) => {
    const insets = useSafeAreaInsets();
    const isFocused = useIsFocused();
    const resolvedAvatarUrl = useProfileAvatarUrl(
        isGroup ? null : profileId,
        avatarUrl
    );

    return (
        <View style={[styles.float, { marginTop: insets.top + space.xs }]}>
        <Glass style={styles.bar} intensity={60}>
            <TouchableOpacity
                onPress={onBack}
                style={styles.backBtn}
                accessibilityRole="button"
                accessibilityLabel="Volver"
                hitSlop={8}
            >
                <Ionicons name="chevron-back" size={26} color={colors.text} />
            </TouchableOpacity>

            {resolvedAvatarUrl ? (
                <TouchableOpacity
                    style={styles.avatarWrap}
                    onPress={async () => {
                        const freshUrl = await getFreshProfileAvatarUrl(
                            isGroup ? null : profileId,
                            avatarUrl
                        );
                        if (freshUrl) onAvatarPress?.(freshUrl);
                    }}
                    accessibilityRole="imagebutton"
                    accessibilityLabel="Ver foto de perfil"
                >
                    <CachedImage uri={resolvedAvatarUrl} style={styles.avatar} />
                    {online && <View style={styles.onlineDot} />}
                </TouchableOpacity>
            ) : (
                <View style={styles.avatarWrap}>
                    <LinearGradient colors={avatarGradient(chatTitle || 'chat')} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
                        {isSelf
                            ? <Ionicons name="bookmark" size={18} color={colors.avatarIcon} />
                            : <Text style={styles.avatarText}>{isGroup ? groupInitialsOf(chatTitle) : initialsOf(chatTitle)}</Text>}
                    </LinearGradient>
                    {online && <View style={styles.onlineDot} />}
                </View>
            )}

            <TouchableOpacity
                style={styles.titleWrap}
                onPress={onInfo}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={[chatTitle, subtitle, 'ver información'].filter(Boolean).join(', ')}
            >
                <Text style={styles.title} numberOfLines={1}>{chatTitle}</Text>
                {subtitle ? (
                    <Text style={[styles.subtitle, online && styles.subtitleOnline]} numberOfLines={1}>{subtitle}</Text>
                ) : null}
            </TouchableOpacity>

            <View style={styles.actions}>
                {onVoiceCall && (
                    <TouchableOpacity
                        onPress={onVoiceCall}
                        style={styles.iconBtn}
                        hitSlop={CALL_SLOP}
                        accessibilityRole="button"
                        accessibilityLabel="Llamar"
                    >
                        <Ionicons name="call-outline" size={18} color={colors.text} />
                    </TouchableOpacity>
                )}
                {onVideoCall && (
                    <TouchableOpacity
                        onPress={onVideoCall}
                        style={styles.iconBtn}
                        hitSlop={CALL_SLOP}
                        accessibilityRole="button"
                        accessibilityLabel="Videollamada"
                    >
                        <Ionicons name="videocam-outline" size={19} color={colors.text} />
                    </TouchableOpacity>
                )}
                <TouchableOpacity
                    onPress={onSummary}
                    disabled={summarizing}
                    style={styles.orbBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Resumen de esta conversación"
                >
                    <PingOrb size={38} state={summarizing ? 'thinking' : 'idle'} paused={!isFocused} />
                </TouchableOpacity>
            </View>
        </Glass>
        </View>
    );
};

const BAR = 60;

const styles = themed(() => StyleSheet.create({
    // The bar floats over the light as a single pane of glass.
    float: {
        marginHorizontal: space.sm + 2,
        borderRadius: BAR / 2,
        boxShadow: `0px 8px 24px ${colors.floatShadow}`,
        zIndex: 10,
    },
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        height: BAR,
        borderRadius: BAR / 2,
        borderWidth: 1,
        borderColor: colors.bubbleEdge,
        paddingLeft: space.xs,
        paddingRight: space.sm,
    },
    backBtn: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
    avatarWrap: { width: 40, height: 40 },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
    },
    onlineDot: {
        position: 'absolute',
        right: -2,
        bottom: -2,
        width: 13,
        height: 13,
        borderRadius: 7,
        backgroundColor: colors.online,
        borderWidth: 2.5,
        borderColor: colors.ink,
    },
    avatarText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.avatarInk },
    titleWrap: { flex: 1, minHeight: 40, justifyContent: 'center', marginLeft: 2 },
    title: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.2, color: colors.text },
    subtitle: { fontFamily: fonts.medium, fontSize: 12, color: colors.textFaint, marginTop: 1 },
    subtitleOnline: { color: colors.online },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    orbBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    iconBtn: {
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.glassDim,
    },
}));
