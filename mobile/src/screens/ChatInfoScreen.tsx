import React, { useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { CachedImage } from '../design/CachedImage';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChatInfoScreenProps } from '../navigation/types';
import { useAuth } from '../context/AuthContext';
import {
    useConversations,
    useDeleteGroup,
    useGroupParticipants,
    useRemoveGroupParticipant,
    useSharedContentSummary,
    useUpdateGroup,
    useUpdateGroupParticipantRole,
    useChatBlock,
    useSetBlocked,
} from '../api/queries';
import { ReportSheet, type ReportTarget } from '../components/safety/ReportSheet';
import { uploadToSupabase } from '../lib/upload';
import { GroupMembersSection } from '../components/chat-info/GroupMembersSection';
import { GroupMemberSheet } from '../components/chat-info/GroupMemberSheet';
import { SharedContentThumbnail } from '../components/shared-content/SharedContentThumbnail';
import { EMPTY_SHARED_CONTENT_SUMMARY, sharedContentCount } from '../utils/sharedContent';
import { colors, gradients, radius, space, themed } from '../design/tokens';
import { fonts, type } from '../design/typography';
import { groupInitialsOf, initialsOf } from '../utils/initials';
import { Glass } from '../design/Glass';
import { avatarGradient, ScreenHeader } from '../design/ScreenHeader';
import { confirmAction } from '../design/ConfirmDialog';

export default function ChatInfoScreen({ route, navigation }: ChatInfoScreenProps) {
    const insets = useSafeAreaInsets();
    const { user } = useAuth();
    const { conversationId, groupMetadata, otherUser, isGroup, isSelf } = route.params;
    const { data: convData } = useConversations();
    const currentConv = convData?.conversations?.find((conversation: any) => conversation.id === conversationId);
    const { data: participantsData = [] } = useGroupParticipants(isGroup ? conversationId : null);
    const summaryQuery = useSharedContentSummary(conversationId);
    const { mutate: updateParticipantRole, isPending: isUpdatingParticipantRole } = useUpdateGroupParticipantRole(conversationId);
    const { mutate: updateGroup } = useUpdateGroup(conversationId);
    const { mutate: deleteGroup, isPending: isDeleting } = useDeleteGroup();
    const { mutate: removeParticipant, isPending: isRemoving } = useRemoveGroupParticipant(conversationId);
    const [managedMember, setManagedMember] = useState<any>(null);
    const [isEditingName, setIsEditingName] = useState(false);
    const [tempName, setTempName] = useState('');
    const [isUpdatingAvatar, setIsUpdatingAvatar] = useState(false);
    const isDirect = !isGroup && !isSelf && !!otherUser?.id;
    const { data: chatBlock } = useChatBlock(conversationId, isDirect);
    const setBlocked = useSetBlocked();
    const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);

    const name = isSelf
        ? 'Para mí'
        : isGroup
            ? currentConv?.groupMetadata?.name || groupMetadata?.name || 'Grupo'
            : otherUser?.full_name || otherUser?.email?.split('@')[0] || 'Chat';
    const avatarUrl = isGroup
        ? currentConv?.groupMetadata?.avatar_url || groupMetadata?.avatar_url
        : otherUser?.avatar_url;
    const initials = isGroup ? groupInitialsOf(name) : initialsOf(name);

    const toggleBlock = () => {
        if (!otherUser?.id) return;
        const blocked = !!chatBlock?.blockedByMe;
        Alert.alert(
            blocked ? `¿Desbloquear a ${name}?` : `¿Bloquear a ${name}?`,
            blocked ? 'Podrá volver a escribirte y llamarte.' : 'No podrá escribirte ni llamarte en este chat. No se le avisará.',
            [
                { text: 'Cancelar', style: 'cancel' },
                {
                    text: blocked ? 'Desbloquear' : 'Bloquear',
                    style: blocked ? 'default' : 'destructive',
                    onPress: () => setBlocked.mutate({ userId: otherUser.id, blocked: !blocked }, {
                        onError: () => Alert.alert('No se pudo cambiar', 'Inténtalo de nuevo en un momento.'),
                    }),
                },
            ],
        );
    };

    const members = useMemo(() => {
        if (!isGroup) return [];
        return participantsData.map((entry: any) => ({
            id: entry.user_id,
            role: entry.role || 'member',
            ...(Array.isArray(entry.profiles) ? entry.profiles[0] : entry.profiles),
        }));
    }, [isGroup, participantsData]);
    const currentMembership = members.find((member: any) => member.id === user?.id);
    const isAdmin = Boolean(isGroup && currentMembership?.role === 'admin');
    const subtitle = isSelf
        ? 'Tu espacio personal'
        : isGroup
            ? `${members.length} participantes`
            : otherUser?.email || otherUser?.phone || '';

    const summary = summaryQuery.data?.summary || EMPTY_SHARED_CONTENT_SUMMARY;
    const recentVisuals = summaryQuery.data?.items || [];
    const commonRoute = { conversationId, title: name, otherUser, isSelf, isGroup, groupMetadata };
    const categories = [
        { key: 'visual' as const, title: 'Fotos y videos', icon: 'images-outline' as const },
        { key: 'audio' as const, title: 'Audios', icon: 'mic-outline' as const },
        { key: 'document' as const, title: 'Documentos', icon: 'document-outline' as const },
        { key: 'link' as const, title: 'Enlaces', icon: 'link-outline' as const },
    ];

    const openCategory = (category: typeof categories[number]['key']) => {
        if (category === 'visual') navigation.navigate('SharedVisualContent', commonRoute);
        else navigation.navigate('SharedContent', { ...commonRoute, category });
    };

    const searchHere = () => navigation.popTo('Chat', {
        conversationId, otherUser, isSelf, isGroup, groupMetadata, mode: route.params.mode, searchAt: Date.now(),
    }, { merge: true });
    const call = (kind: 'voice' | 'video') => navigation.getParent<any>()?.navigate('Call', {
        conversationId, otherUser, isGroup: !!isGroup, groupName: isGroup ? name : undefined, type: kind,
    });

    const handlePickGroupImage = async () => {
        if (!isAdmin) return;
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.5 });
        if (result.canceled || !result.assets[0]?.uri) return;
        try {
            setIsUpdatingAvatar(true);
            const publicUrl = await uploadToSupabase(result.assets[0].uri, 'chat-media', 'image/jpeg');
            if (!publicUrl) throw new Error('Upload failed');
            updateGroup({ avatar_url: publicUrl });
        } catch {
            Alert.alert('Error', 'No se pudo actualizar la imagen del grupo.');
        } finally {
            setIsUpdatingAvatar(false);
        }
    };

    const saveName = () => {
        const nextName = tempName.trim();
        if (!nextName || nextName === name) return setIsEditingName(false);
        updateGroup({ name: nextName }, { onSuccess: () => setIsEditingName(false) });
    };

    const toggleAdmin = async (member: any) => {
        const makeAdmin = member.role !== 'admin';
        const ok = await confirmAction({
            title: makeAdmin ? 'Hacer administrador' : 'Quitar administrador',
            message: `${member.full_name || member.email} ${makeAdmin ? 'podrá' : 'ya no podrá'} administrar el grupo.`,
            confirmLabel: 'Confirmar',
            destructive: false,
        });
        if (!ok) return;
        updateParticipantRole({ userId: member.id, role: makeAdmin ? 'admin' : 'member' }, {
            onError: () => Alert.alert('No se pudo cambiar', 'Inténtalo de nuevo en un momento.'),
        });
    };

    const removeMember = async (member: any) => {
        const ok = await confirmAction({
            title: `¿Sacar a ${member.full_name || member.email}?`,
            message: 'Ya no verá este chat ni recibirá sus mensajes. Lo que escribió y los compromisos que tenga se mantienen.',
            confirmLabel: 'Sacar',
            icon: 'person-remove-outline',
        });
        if (!ok) return;
        removeParticipant(member.id, {
            onError: () => Alert.alert('No se pudo sacar del grupo', 'Inténtalo de nuevo en un momento.'),
        });
    };

    const leaveGroup = async () => {
        if (!user?.id) return;
        const others = members.filter((member: any) => member.id !== user.id);
        const message = others.length === 0
            ? 'No queda nadie más, así que el grupo se cerrará.'
            : `Dejarás de ver este chat y de recibir sus mensajes. Tus compromisos se mantienen.${isAdmin && !others.some((member: any) => member.role === 'admin')
                ? ' Quedará a cargo la persona que lleva más tiempo en el grupo.' : ''}`;
        const ok = await confirmAction({ title: '¿Salir del grupo?', message, confirmLabel: 'Salir', icon: 'exit-outline' });
        if (!ok) return;
        removeParticipant(user.id, {
            onSuccess: () => navigation.popTo('ConversationsList'),
            onError: () => Alert.alert('No se pudo salir del grupo', 'Inténtalo de nuevo en un momento.'),
        });
    };

    const confirmDeleteGroup = async () => {
        const ok = await confirmAction({
            title: 'Eliminar grupo',
            message: 'Se eliminará para todos los participantes. Esta acción no se puede deshacer.',
        });
        if (!ok) return;
        deleteGroup(conversationId, {
            onSuccess: () => navigation.popTo('ConversationsList'),
            onError: () => Alert.alert('No se pudo eliminar el grupo', 'Inténtalo nuevamente.'),
        });
    };

    return (
        <View style={styles.container}>
            <ScreenHeader title={isGroup ? 'Info del grupo' : 'Info del chat'} onBack={() => navigation.goBack()} />
            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, space.lg) + space.xl }]}>
                <View style={styles.heroWrap}>
                    <Glass style={styles.hero} tint={colors.glassTintLight}>
                        <TouchableOpacity onPress={handlePickGroupImage} disabled={!isAdmin || isUpdatingAvatar} style={styles.avatarRing} accessibilityLabel={isAdmin ? 'Cambiar imagen del grupo' : undefined}>
                            <LinearGradient colors={avatarGradient(name)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.avatar}>
                                {isUpdatingAvatar ? <ActivityIndicator color={colors.onAccent} /> : avatarUrl
                                    ? <CachedImage uri={avatarUrl} style={styles.avatarImage} />
                                    : isSelf ? <Ionicons name="bookmark" size={38} color={colors.avatarIcon} /> : <Text style={styles.initials}>{initials}</Text>}
                            </LinearGradient>
                            {isAdmin && <View style={styles.camera}><Ionicons name="camera" size={14} color={colors.onAccent} /></View>}
                        </TouchableOpacity>
                        {isEditingName ? (
                            <View style={styles.editRow}>
                                <TextInput
                                    value={tempName}
                                    onChangeText={setTempName}
                                    onSubmitEditing={saveName}
                                    autoFocus
                                    style={styles.nameInput}
                                    selectionColor={colors.accent}
                                />
                                <TouchableOpacity onPress={saveName} accessibilityLabel="Guardar nombre"><Ionicons name="checkmark-circle" size={30} color={colors.success} /></TouchableOpacity>
                                <TouchableOpacity onPress={() => setIsEditingName(false)} accessibilityLabel="Cancelar"><Ionicons name="close-circle" size={30} color={colors.textFaint} /></TouchableOpacity>
                            </View>
                        ) : (
                            <View style={styles.nameRow}>
                                <Text style={styles.name} numberOfLines={2}>{name}</Text>
                                {isAdmin && (
                                    <TouchableOpacity onPress={() => { setTempName(name); setIsEditingName(true); }} accessibilityLabel="Cambiar nombre del grupo" hitSlop={8}>
                                        <Ionicons name="pencil" size={16} color={colors.textSoft} />
                                    </TouchableOpacity>
                                )}
                            </View>
                        )}
                        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
                        {isAdmin && (
                            <TouchableOpacity style={styles.compactAction} onPress={() => navigation.navigate('AddParticipants', { conversationId })} activeOpacity={0.85}>
                                <LinearGradient colors={gradients.accent} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                                <Ionicons name="person-add-outline" size={17} color={colors.onAccent} />
                                <Text style={styles.compactActionText}>Añadir participante</Text>
                            </TouchableOpacity>
                        )}
                    </Glass>
                </View>

                <View style={styles.actions}>
                    {!isSelf && <InfoAction icon="call-outline" label="Llamar" onPress={() => call('voice')} />}
                    {!isSelf && <InfoAction icon="videocam-outline" label="Video" onPress={() => call('video')} />}
                    <InfoAction icon="search" label="Buscar" onPress={searchHere} />
                </View>

                {/* Grouped cards, like Perfil: the rows say what they are. */}
                <View style={styles.card}>
                    <Glass style={[StyleSheet.absoluteFill, styles.cardGlass]} tint={colors.glassTintLight} />
                    {summaryQuery.isError && (
                        <TouchableOpacity style={styles.errorRow} onPress={() => summaryQuery.refetch()}>
                            <Ionicons name="refresh" size={15} color={colors.danger} />
                            <Text style={styles.errorText}>No se pudo cargar. Toca para reintentar.</Text>
                        </TouchableOpacity>
                    )}
                    {categories.map((category, index) => (
                        <TouchableOpacity key={category.key} style={styles.contentRow} onPress={() => openCategory(category.key)}>
                            {index > 0 && <View pointerEvents="none" style={styles.divider} />}
                            <View style={styles.contentIcon}><Ionicons name={category.icon} size={20} color={colors.accentBright} /></View>
                            <View style={styles.contentInfo}>
                                <Text style={styles.contentTitle}>{category.title}</Text>
                                {category.key === 'visual' && recentVisuals.length > 0 ? (
                                    <View style={styles.previewRow}>{recentVisuals.slice(0, 3).map((item) => <SharedContentThumbnail key={item.id} item={item} size={48} />)}</View>
                                ) : (
                                    <Text style={styles.contentEmpty}>{summaryQuery.isLoading ? 'Cargando…' : sharedContentCount(summary, category.key) === 0 ? 'Sin contenido' : 'Ver contenido compartido'}</Text>
                                )}
                            </View>
                            {summaryQuery.isLoading
                                ? <ActivityIndicator size="small" color={colors.textFaint} />
                                : <Text style={styles.count}>{sharedContentCount(summary, category.key)}</Text>}
                            <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
                        </TouchableOpacity>
                    ))}
                </View>

                {isGroup && (
                    <GroupMembersSection
                        members={members}
                        isAdmin={isAdmin}
                        currentUserId={user?.id}
                        busy={isUpdatingParticipantRole || isRemoving}
                        onManage={setManagedMember}
                    />
                )}

                {isDirect && (
                    <View style={[styles.card, styles.deleteWrap]}>
                        <Glass style={[StyleSheet.absoluteFill, styles.cardGlass]} tint={colors.glassTintLight} />
                        <TouchableOpacity style={styles.deleteButton} onPress={toggleBlock} disabled={setBlocked.isPending} accessibilityLabel={chatBlock?.blockedByMe ? `Desbloquear a ${name}` : `Bloquear a ${name}`}>
                            <Ionicons name="hand-left-outline" size={19} color={colors.danger} />
                            <Text style={styles.deleteText}>{chatBlock?.blockedByMe ? `Desbloquear a ${name}` : `Bloquear a ${name}`}</Text>
                        </TouchableOpacity>
                        <View pointerEvents="none" style={styles.fullDivider} />
                        <TouchableOpacity style={styles.deleteButton} onPress={() => setReportTarget({ kind: 'user', userId: otherUser.id, name, conversationId })} accessibilityLabel={`Denunciar a ${name}`}>
                            <Ionicons name="flag-outline" size={19} color={colors.danger} />
                            <Text style={styles.deleteText}>Denunciar a {name}</Text>
                        </TouchableOpacity>
                    </View>
                )}

                {!!currentMembership && (
                    <View style={[styles.card, styles.deleteWrap]}>
                        <Glass style={[StyleSheet.absoluteFill, styles.cardGlass]} tint={colors.glassTintLight} />
                        <TouchableOpacity style={styles.deleteButton} onPress={leaveGroup} disabled={isRemoving || isDeleting} accessibilityRole="button">
                            <Ionicons name="exit-outline" size={19} color={colors.danger} />
                            <Text style={styles.deleteText}>Salir del grupo</Text>
                        </TouchableOpacity>
                        {isAdmin && (
                            <>
                                <View pointerEvents="none" style={styles.fullDivider} />
                                <TouchableOpacity style={styles.deleteButton} onPress={confirmDeleteGroup} disabled={isRemoving || isDeleting} accessibilityRole="button">
                                    <Ionicons name="trash-outline" size={19} color={colors.danger} />
                                    <Text style={styles.deleteText}>{isDeleting ? 'Eliminando…' : 'Eliminar grupo para todos'}</Text>
                                </TouchableOpacity>
                            </>
                        )}
                    </View>
                )}
            </ScrollView>
            <GroupMemberSheet member={managedMember} onClose={() => setManagedMember(null)} onToggleAdmin={toggleAdmin} onRemove={removeMember} />
            <ReportSheet target={reportTarget} onClose={() => setReportTarget(null)} />
        </View>
    );
}

function InfoAction({ icon, label, onPress }: { icon: 'call-outline' | 'videocam-outline' | 'search'; label: string; onPress: () => void }) {
    return (
        <TouchableOpacity onPress={onPress} style={styles.action} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={label === 'Buscar' ? 'Buscar en este chat' : label}>
            <Glass style={[StyleSheet.absoluteFill, styles.cardGlass]} tint={colors.glassTintLight} />
            <Ionicons name={icon} size={22} color={colors.accentBright} />
            <Text style={styles.actionText}>{label}</Text>
        </TouchableOpacity>
    );
}

const AVATAR = 92;

const styles = themed(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    content: { paddingTop: space.lg },
    heroWrap: { paddingHorizontal: space.lg },
    hero: {
        borderRadius: radius.xl,
        borderTopColor: colors.glassEdge,
        alignItems: 'center',
        paddingTop: space.xxl,
        paddingBottom: space.xl,
        paddingHorizontal: space.xl,
    },
    avatarRing: {
        padding: 3,
        borderRadius: radius.full,
        marginBottom: space.md,
    },
    avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    avatarImage: { width: '100%', height: '100%' },
    initials: { fontFamily: fonts.bold, fontSize: 32, color: colors.onAccent },
    camera: {
        position: 'absolute',
        right: -4,
        bottom: -4,
        width: 28,
        height: 28,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accent,
        borderWidth: 2,
        borderColor: colors.ink,
    },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, maxWidth: '100%' },
    name: { ...type.title, fontSize: 23, textAlign: 'center', flexShrink: 1 },
    subtitle: { ...type.subhead, marginTop: 4, textAlign: 'center' },
    editRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, width: '100%' },
    nameInput: {
        flex: 1,
        fontFamily: fonts.semibold,
        fontSize: 19,
        color: colors.text,
        borderBottomWidth: 1.5,
        borderBottomColor: colors.accent,
        paddingVertical: 5,
    },
    compactAction: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        marginTop: space.lg,
        paddingHorizontal: space.lg,
        paddingVertical: 10,
        borderRadius: radius.full,
        overflow: 'hidden',
    },
    compactActionText: { fontFamily: fonts.semibold, fontSize: 14, color: colors.onAccent },
    actions: { flexDirection: 'row', gap: space.sm + 2, marginTop: space.md, marginHorizontal: space.lg },
    action: { flex: 1, height: 68, borderRadius: radius.lg, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 5 },
    actionText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.text },
    card: { marginTop: space.lg, marginHorizontal: space.lg, borderRadius: radius.lg, overflow: 'hidden' },
    cardGlass: { borderRadius: radius.lg, borderTopColor: colors.glassEdge },
    contentRow: {
        minHeight: 68,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: space.lg,
        paddingVertical: space.md,
        gap: space.md,
    },
    divider: {
        position: 'absolute',
        top: 0,
        left: space.lg + 40 + space.md,
        right: 0,
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.separator,
    },
    contentIcon: { width: 40, height: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentTint },
    contentInfo: { flex: 1 },
    contentTitle: { fontFamily: fonts.semibold, fontSize: 15, color: colors.text },
    contentEmpty: { ...type.caption, color: colors.textFaint, marginTop: 3 },
    previewRow: { flexDirection: 'row', gap: 5, marginTop: space.sm },
    count: { fontFamily: fonts.semibold, fontSize: 14, color: colors.textSoft, minWidth: 24, textAlign: 'right' },
    errorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: space.lg, marginTop: space.md, padding: 10, borderRadius: radius.md, backgroundColor: colors.dangerTint },
    errorText: { ...type.caption, color: colors.danger },
    deleteWrap: { marginBottom: space.xxl },
    deleteButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingVertical: 15 },
    deleteText: { fontFamily: fonts.semibold, fontSize: 15, color: colors.danger },
    fullDivider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.separator, marginHorizontal: space.lg },
}));
