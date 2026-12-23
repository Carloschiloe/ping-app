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
import { colors, space } from '../design/tokens';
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
        <Glass style={[styles.bar, { paddingTop: insets.top + space.xs }]} intensity={60}>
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
                            ? <Ionicons name="bookmark" size={18} color={colors.accentBright} />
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
    );
};

const styles = StyleSheet.create({
    bar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingHorizontal: space.sm,
        paddingBottom: space.sm + 2,
        borderWidth: 0,
        borderBottomWidth: StyleSheet.hairlineWidth,
        zIndex: 10,
    },
    backBtn: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
    avatarWrap: { width: 40, height: 40 },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: 14,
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
    avatarText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.silver },
    titleWrap: { flex: 1, minHeight: 40, justifyContent: 'center', marginLeft: 2 },
    title: { fontFamily: fonts.semibold, fontSize: 16, letterSpacing: -0.2, color: colors.text },
    subtitle: { fontFamily: fonts.medium, fontSize: 12, color: colors.textFaint, marginTop: 1 },
    subtitleOnline: { color: colors.online },
    actions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    orbBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    iconBtn: {
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.glassRaised,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: colors.glassBorder,
    },
});
