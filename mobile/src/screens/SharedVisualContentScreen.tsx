import React, { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useConversations, useSharedContent } from '../api/queries';
import type { SharedVisualContentScreenProps } from '../navigation/types';
import type { SharedContentItem, SharedVisualKind } from '../types/sharedContent';
import { SharedContentThumbnail } from '../components/shared-content/SharedContentThumbnail';
import { SharedMediaViewer } from '../components/shared-content/SharedMediaViewer';
import { EMPTY_SHARED_CONTENT_SUMMARY, visualFilters } from '../utils/sharedContent';
import { useSharedItemActions } from '../hooks/useSharedItemActions';
import { ForwardMessagesModal } from '../components/ForwardMessagesModal';
import { colors, radius, space, themed } from '../design/tokens';
import { fonts, type } from '../design/typography';
import { ScreenHeader } from '../design/ScreenHeader';

export default function SharedVisualContentScreen({ route, navigation }: SharedVisualContentScreenProps) {
    const { width } = useWindowDimensions();
    const [kind, setKind] = useState<SharedVisualKind | undefined>();
    const [viewerIndex, setViewerIndex] = useState<number | null>(null);
    const { data: conversationsData } = useConversations();
    const { canDelete, confirmDelete, forwardItem, setForwardItem, isForwarding, forwardToConversation } =
        useSharedItemActions(route.params.conversationId, () => setViewerIndex(null));
    const query = useSharedContent(route.params.conversationId, 'visual', kind);
    const items = query.data?.pages.flatMap((page) => page.items) || [];
    const summary = query.data?.pages[0]?.summary || EMPTY_SHARED_CONTENT_SUMMARY;
    const filters = visualFilters(summary);
    const tileSize = Math.floor((width - 8) / 3);

    const goToMessage = (item: SharedContentItem) => {
        setViewerIndex(null);
        navigation.navigate('Chat', {
            conversationId: route.params.conversationId,
            otherUser: route.params.otherUser,
            isSelf: route.params.isSelf,
            isGroup: route.params.isGroup,
            groupMetadata: route.params.groupMetadata,
            scrollToMessageId: item.messageId,
        });
    };

    const header = <ScreenHeader title="Fotos y videos" onBack={() => navigation.goBack()} />;

    if (query.isLoading) {
        return <View style={styles.container}>{header}<View style={styles.center}><ActivityIndicator color={colors.accentBright} /></View></View>;
    }
    if (query.isError) {
        return (
            <View style={styles.container}>
                {header}
                <View style={styles.center}>
                    <Text style={styles.emptyText}>No se pudieron cargar fotos y videos.</Text>
                    <TouchableOpacity onPress={() => query.refetch()}><Text style={styles.retry}>Reintentar</Text></TouchableOpacity>
                </View>
            </View>
        );
    }

    return (
        <GestureHandlerRootView style={styles.container}>
            {header}
            {filters.length > 0 && (
                <View style={styles.filters}>
                    {filters.map((filter) => {
                        const active = (filter === 'all' && !kind) || filter === kind;
                        return (
                            <TouchableOpacity
                                key={filter}
                                onPress={() => setKind(filter === 'all' ? undefined : filter)}
                                style={[styles.filter, active ? styles.filterOn : styles.filterIdle]}
                                hitSlop={{ top: 8, bottom: 8 }}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                            >
                                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                                    {filter === 'all' ? 'Todos' : filter === 'image' ? 'Fotos' : 'Videos'}
                                </Text>
                            </TouchableOpacity>
                        );
                    })}
                </View>
            )}
            <FlatList
                data={items}
                numColumns={3}
                keyExtractor={(item) => item.id}
                renderItem={({ item, index }) => (
                    <TouchableOpacity accessibilityRole="button" accessibilityLabel={item.type === 'video' ? 'Abrir video' : 'Abrir foto'} onPress={() => setViewerIndex(index)} style={[styles.tile, { width: tileSize, height: tileSize }]}>
                        <SharedContentThumbnail item={item} size={tileSize} />
                    </TouchableOpacity>
                )}
                contentContainerStyle={items.length === 0 ? styles.empty : styles.grid}
                ListEmptyComponent={<Text style={styles.emptyText}>No hay fotos ni videos compartidos.</Text>}
                onEndReached={() => { if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
                ListFooterComponent={query.isFetchingNextPage ? <ActivityIndicator style={styles.footer} color={colors.accentBright} /> : null}
            />
            <SharedMediaViewer
                visible={viewerIndex !== null}
                items={items}
                initialIndex={viewerIndex || 0}
                onClose={() => setViewerIndex(null)}
                onGoToMessage={goToMessage}
                canDelete={canDelete}
                onForward={(item) => {
                    setViewerIndex(null);
                    setForwardItem(item);
                }}
                onDelete={confirmDelete}
            />
            <ForwardMessagesModal
                visible={Boolean(forwardItem)}
                conversations={conversationsData?.conversations || []}
                currentConversationId={route.params.conversationId}
                selectedCount={1}
                isForwarding={isForwarding}
                onClose={() => setForwardItem(null)}
                onSelectConversation={forwardToConversation}
            />
        </GestureHandlerRootView>
    );
}

const styles = themed(() => StyleSheet.create({
    container: { flex: 1, backgroundColor: 'transparent' },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    emptyText: { ...type.subhead, textAlign: 'center' },
    retry: { fontFamily: fonts.semibold, fontSize: 14, color: colors.accentBright, marginTop: 10 },
    filters: { flexDirection: 'row', paddingHorizontal: space.xl, paddingVertical: space.md, gap: space.sm },
    filter: { paddingHorizontal: 15, height: 32, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    filterIdle: { backgroundColor: colors.glassDim },
    filterOn: { backgroundColor: colors.accentTint },
    filterText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.textSoft },
    filterTextActive: { color: colors.accentBright },
    grid: { paddingTop: 2 },
    tile: { margin: 1, overflow: 'hidden', backgroundColor: colors.glassRaised },
    empty: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
    footer: { marginVertical: space.lg },
}));
