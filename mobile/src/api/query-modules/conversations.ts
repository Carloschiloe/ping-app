import { useEffect, useRef } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { ownTopic } from '../../lib/realtimeChannels';
import { apiClient } from '../client';
import { useAuth } from '../../context/AuthContext';
import { reconcileConfirmedMessage } from '../../utils/messageReconciliation';
import type {
    SharedContentCategory,
    SharedContentResponse,
    SharedVisualKind,
} from '../../types/sharedContent';

function normalizeRealtimeMessage(row: any) {
    if (!row) return row;
    if (row.deleted_at) {
        return {
            ...row,
            content: null,
            text: 'Mensaje eliminado',
            metadata: { tombstone: true },
            meta: { tombstone: true },
            media_url: null,
            media_bucket: null,
            media_object_path: null,
            message_reactions: [],
        };
    }
    return {
        ...row,
        text: row.content ?? row.text ?? null,
        meta: row.metadata ?? row.meta ?? {},
    };
}

function reconcileMessagePages(oldData: any, confirmed: any) {
    if (!oldData?.pages) return oldData;

    const allMessages = oldData.pages.flatMap((page: any) => page.messages);
    const reconciled = reconcileConfirmedMessage(allMessages, confirmed);
    const lengthDelta = reconciled.length - allMessages.length;
    let cursor = 0;

    return {
        ...oldData,
        pages: oldData.pages.map((page: any, index: number) => {
            const pageLength = Math.max(
                0,
                page.messages.length + (index === 0 ? lengthDelta : 0)
            );
            const nextPage = {
                ...page,
                messages: reconciled.slice(cursor, cursor + pageLength),
            };
            cursor += pageLength;
            return nextPage;
        }),
    };
}

/** Puts a message the server accepted in its chat, in place of the one that was waiting. */
export function placeSentMessage(queryClient: ReturnType<typeof useQueryClient>, conversationId: string, message: any) {
    if (!message) return;
    queryClient.setQueriesData(
        { queryKey: ['conversation-messages', conversationId] },
        (oldData: any) => reconcileMessagePages(oldData, message),
    );
}

function realtimeMessageId(payload: any): string | null {
    const row = payload?.new || payload?.old;
    return typeof row?.message_id === 'string' ? row.message_id : null;
}

function hasCachedConversationMessage(queryClient: ReturnType<typeof useQueryClient>, conversationId: string, messageId: string) {
    return queryClient.getQueriesData({ queryKey: ['conversation-messages', conversationId] }).some(([, data]: any) =>
        data?.pages?.some((page: any) => page.messages?.some((message: any) => message.id === messageId))
    );
}

export const useConversations = () => {
    const queryClient = useQueryClient();
    const invalidationTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => {
        const scheduleInvalidation = () => {
            if (invalidationTimerRef.current) return;
            invalidationTimerRef.current = setTimeout(() => {
                invalidationTimerRef.current = null;
                queryClient.invalidateQueries({ queryKey: ['conversations'] });
            }, 120);
        };
        const channel = supabase
            .channel(ownTopic('conversations-list'))
            .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => {
                scheduleInvalidation();
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'message_receipts' }, () => {
                scheduleInvalidation();
            })
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    scheduleInvalidation();
                }
            });
        return () => {
            if (invalidationTimerRef.current) {
                clearTimeout(invalidationTimerRef.current);
                invalidationTimerRef.current = null;
            }
            supabase.removeChannel(channel);
        };
    }, [queryClient]);

    return useQuery({
        queryKey: ['conversations'],
        // Said out loud: the list comes inside an object, it is not the list itself.
        queryFn: (): Promise<{ conversations?: any[] }> => apiClient.get('/conversations'),
        staleTime: 5_000,
        refetchOnMount: true,
        refetchOnReconnect: 'always',
        retry: 2,
        retryDelay: attemptIndex => Math.min(1_000 * (2 ** attemptIndex), 5_000),
        // Realtime da inmediatez; este intervalo es solo reconciliacion de
        // seguridad ante eventos perdidos. Mount/reconnect tambien refetchean.
        refetchInterval: 60_000,
        refetchIntervalInBackground: false,
    });
};

export const useConversationMessages = (conversationId: string, scrollToMessageId?: string) => {
    const queryClient = useQueryClient();
    const { user } = useAuth();
    const refreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const refreshConversationListRef = useRef(false);

    useEffect(() => {
        if (!conversationId) return;
        const scheduleRefresh = (includeConversationList = false) => {
            refreshConversationListRef.current = refreshConversationListRef.current || includeConversationList;
            if (refreshTimerRef.current) return;
            refreshTimerRef.current = setTimeout(() => {
                refreshTimerRef.current = null;
                const includeList = refreshConversationListRef.current;
                refreshConversationListRef.current = false;
                void queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
                if (includeList) void queryClient.invalidateQueries({ queryKey: ['conversations'] });
            }, 120);
        };
        const channel = supabase
            .channel(ownTopic(`messages-${conversationId}`))
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
                const newMsg = normalizeRealtimeMessage(payload.new);
                queryClient.setQueriesData({ queryKey: ['conversation-messages', conversationId] }, (oldData: any) => {
                    return reconcileMessagePages(oldData, newMsg);
                });
            })
            .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
                const updatedMsg = normalizeRealtimeMessage(payload.new);
                queryClient.setQueriesData({ queryKey: ['conversation-messages', conversationId] }, (oldData: any) => {
                    if (!oldData) return oldData;
                    return {
                        ...oldData,
                        pages: oldData.pages.map((page: any) => ({
                            ...page,
                            messages: page.messages.map((m: any) => m.id === updatedMsg.id ? { ...m, ...updatedMsg } : m)
                        }))
                    };
                });
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversationId}` }, (payload) => {
                const deletedId = payload.old.id;
                queryClient.setQueriesData({ queryKey: ['conversation-messages', conversationId] }, (oldData: any) => {
                    if (!oldData) return oldData;
                    return {
                        ...oldData,
                        pages: oldData.pages.map((page: any) => ({
                            ...page,
                            messages: page.messages.filter((m: any) => m.id !== deletedId)
                        }))
                    };
                });
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'message_reactions' }, (payload) => {
                const messageId = realtimeMessageId(payload);
                if (messageId && hasCachedConversationMessage(queryClient, conversationId, messageId)) {
                    scheduleRefresh();
                }
            })
            .on('postgres_changes', { event: '*', schema: 'public', table: 'message_receipts' }, (payload) => {
                const messageId = realtimeMessageId(payload);
                if (messageId && hasCachedConversationMessage(queryClient, conversationId, messageId)) {
                    scheduleRefresh(true);
                }
            })
            .subscribe((status) => {
                if (status === 'SUBSCRIBED') {
                    scheduleRefresh();
                }
            });
        return () => {
            if (refreshTimerRef.current) {
                clearTimeout(refreshTimerRef.current);
                refreshTimerRef.current = null;
            }
            refreshConversationListRef.current = false;
            void supabase.removeChannel(channel);
        };
    }, [conversationId, queryClient, user?.id]);

    return useInfiniteQuery({
        queryKey: ['conversation-messages', conversationId, scrollToMessageId],
        queryFn: async ({ pageParam }) => {
            const url = `/conversations/${conversationId}/messages`;
            const params = new URLSearchParams();
            // The window around a message, then what is older than it.
            if (pageParam) params.append('before', pageParam as string);
            else if (scrollToMessageId) params.append('scrollToMessageId', scrollToMessageId);
            const queryString = params.toString();
            return apiClient.get(url + (queryString ? `?${queryString}` : ''));
        },
        initialPageParam: null,
        getNextPageParam: (lastPage: any) => {
            if (!lastPage.hasMore || lastPage.messages.length === 0) return undefined;
            return lastPage.messages[lastPage.messages.length - 1].created_at;
        },
        enabled: !!conversationId,
        // Going to another part of the same chat keeps this one on screen meanwhile.
        placeholderData: (previous: any, previousQuery) =>
            previousQuery?.queryKey[1] === conversationId && previous?.pages[0]?.targetFound !== false ? previous : undefined,
        staleTime: 5_000,
        refetchOnMount: true,
        refetchOnReconnect: 'always',
        retry: 2,
        retryDelay: attemptIndex => Math.min(1_000 * (2 ** attemptIndex), 5_000),
        refetchInterval: 60_000,
        refetchIntervalInBackground: false,
    });
};


export const useSharedContentSummary = (conversationId: string) => useQuery({
    queryKey: ['shared-content', conversationId, 'summary'],
    queryFn: () => apiClient.get(`/conversations/${conversationId}/shared-content?category=summary`) as Promise<SharedContentResponse>,
    enabled: !!conversationId,
});

export const useSharedContent = (
    conversationId: string,
    category: Exclude<SharedContentCategory, 'summary'>,
    kind?: SharedVisualKind,
) => useInfiniteQuery({
    queryKey: ['shared-content', conversationId, category, kind || 'all'],
    queryFn: ({ pageParam }) => {
        const params = new URLSearchParams({ category, limit: '30' });
        if (kind) params.set('kind', kind);
        if (pageParam) params.set('cursor', pageParam);
        return apiClient.get(`/conversations/${conversationId}/shared-content?${params}`) as Promise<SharedContentResponse>;
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    enabled: !!conversationId,
});

export const useSendConversationMessage = (conversationId: string) => {
    const queryClient = useQueryClient();
    const { user, profile } = useAuth();

    return useMutation({
        mutationFn: (data: {
            text: string;
            reply_to_id?: string;
            mentioned_user_id?: string;
            client_message_id?: string;
            meta?: any;
            attachmentId?: string;
            attachment?: {
                attachmentId?: string;
                bucket?: 'chat-media';
                objectPath?: string;
                mimeType: string;
                fileName: string;
                durationMs?: number;
            };
        }) => {
            const { attachment, ...message } = data;
            return apiClient.post(`/conversations/${conversationId}/messages`, {
                ...message,
                attachmentId: data.attachmentId || attachment?.attachmentId,
                ...(attachment?.attachmentId ? {} : attachment ? { attachment } : {}),
            });
        },
        onMutate: async (data) => {
            await queryClient.cancelQueries({ queryKey: ['conversation-messages', conversationId] });
            const temporaryId = `temp-${data.client_message_id || Date.now()}`;

            if (queryClient.getQueriesData({ queryKey: ['conversation-messages', conversationId] }).length > 0) {
                const optimisticMsg = {
                    id: temporaryId,
                    client_message_id: data.client_message_id,
                    conversation_id: conversationId,
                    sender_id: user?.id,
                    text: data.text,
                    created_at: new Date().toISOString(),
                    status: 'sending',
                    meta: data.meta || {},
                    ...(data.attachment ? {
                        media_bucket: data.attachment.bucket,
                        media_object_path: data.attachment.objectPath,
                        attachment: data.attachment.attachmentId ? {
                            id: data.attachment.attachmentId,
                            mimeType: data.attachment.mimeType,
                            originalFilename: data.attachment.fileName,
                            durationMs: data.attachment.durationMs,
                            lifecycleStatus: 'uploaded',
                        } : null,
                        metadata: {
                            ...(data.meta || {}),
                            attachment: {
                                id: data.attachment.attachmentId,
                                mimeType: data.attachment.mimeType,
                                fileName: data.attachment.fileName,
                                durationMs: data.attachment.durationMs,
                            },
                        },
                    } : {}),
                    reply_to_id: data.reply_to_id,
                    profiles: {
                        id: user?.id,
                        full_name: profile?.full_name,
                        avatar_url: profile?.avatar_url,
                        email: user?.email,
                    }
                };

                queryClient.setQueriesData({ queryKey: ['conversation-messages', conversationId] }, (old: any) => {
                    if (!old) return old;
                    const newPages = [...old.pages];
                    newPages[0] = {
                        ...newPages[0],
                        messages: [optimisticMsg, ...newPages[0].messages]
                    };
                    return { ...old, pages: newPages };
                });
            }

            return { temporaryId };
        },
        onError: (_err, _newMessage, context: any) => {
            // Only its own bubble goes: putting back the whole earlier list
            // would also erase what arrived or was sent meanwhile.
            if (!context?.temporaryId) return;
            queryClient.setQueriesData({ queryKey: ['conversation-messages', conversationId] }, (old: any) => (old?.pages ? {
                ...old,
                pages: old.pages.map((page: any) => ({
                    ...page,
                    messages: page.messages.filter((message: any) => message.id !== context.temporaryId),
                })),
            } : old));
        },
        onSuccess: (result: any) => {
            placeSentMessage(queryClient, conversationId, result?.message);
        },
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        },
    });
};

export const useUpdateMessageStatus = () => {
    return useMutation({
        mutationFn: async ({ messageId, status }: { messageId: string, status: string }) =>
            apiClient.patch(`/messages/${messageId}/status`, { status })
    });
};

export const useMarkConversationAsRead = (conversationId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (overrideConversationId?: string) => apiClient.patch(`/conversations/${overrideConversationId || conversationId}/read`, {}),
        onSuccess: (_data, overrideConversationId) => {
            const targetConversationId = overrideConversationId || conversationId;
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
            if (targetConversationId) {
                queryClient.invalidateQueries({ queryKey: ['conversation-messages', targetConversationId] });
            }
        }
    });
};

export const useMarkConversationAsUnread = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (conversationId: string) => apiClient.patch(`/conversations/${conversationId}/unread`, {}),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        }
    });
};


export const useToggleArchive = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (id: string) => apiClient.patch(`/conversations/${id}/archive`, {}),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        },
    });
};

export const useCreateConversation = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (otherUserId: string) => apiClient.post('/conversations', { otherUserId }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        },
    });
};

export const useGetOrCreateSelfConversation = () => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: () => apiClient.post('/conversations/self', {}),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        },
    });
};

export function parseSelfConversationId(raw: unknown): string {
    if (!raw || typeof raw !== 'object' || typeof (raw as Record<string, unknown>).conversationId !== 'string') {
        throw new Error('invalid_self_conversation_shape');
    }
    const conversationId = ((raw as Record<string, unknown>).conversationId as string).trim();
    if (!conversationId) throw new Error('invalid_self_conversation_shape');
    return conversationId;
}

/**
 * Main Ping needs the actor-owned self-chat only to hydrate its durable
 * conversation projection. The idempotent endpoint is owned by this module,
 * keeping agent.ts free of conversation writes and preserving its static
 * safety boundary.
 */
export const useSelfConversationId = (enabled = true) => useQuery({
    queryKey: ['agent-self-conversation-id'],
    queryFn: async () => parseSelfConversationId(await apiClient.post('/conversations/self', {})),
    enabled,
    staleTime: 5 * 60_000,
    retry: 1,
});

export const useDeleteMessage = (conversationId: string) => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async (messageId: string) => apiClient.delete(`/messages/${messageId}`),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['conversation-messages', conversationId] });
            queryClient.invalidateQueries({ queryKey: ['conversation-media', conversationId] });
            queryClient.invalidateQueries({ queryKey: ['shared-content', conversationId] });
            queryClient.invalidateQueries({ queryKey: ['conversations'] });
        },
    });
};

export const useClearAgentConversationHistory = (conversationId?: string, dialogueScopeKey?: string) => {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: async () => {
            if (!conversationId) throw new Error('Agent conversation is not ready');
            const scope = dialogueScopeKey || conversationId;
            const query = scope ? `?dialogueScopeKey=${encodeURIComponent(scope)}` : '';
            return apiClient.delete(`/conversations/${conversationId}/agent-turns${query}`);
        },
        onSuccess: () => {
            if (!conversationId) return;
            queryClient.setQueryData(['agent-conversation-turns', conversationId], { enabled: true, turns: [] });
        },
    });
};
