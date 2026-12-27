import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { useDebouncedValue } from './useDebouncedValue';
import { searchStatus } from '../utils/searchText';

type Found = { results: { id: string; createdAt: string }[]; more: boolean };

/** Looking for a word inside one chat and stepping through where it was said. */
export function useChatSearch({ conversationId, loadedIds, bringMessage, scrollToMessage, onClose }: {
    conversationId: string;
    loadedIds: string[];
    /** Load the messages around one that is not in the chat yet. */
    bringMessage: (id: string) => void;
    scrollToMessage: (id: string) => boolean;
    onClose: () => void;
}) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const [index, setIndex] = useState(0);
    const term = useDebouncedValue(query, 300).trim();
    const enabled = open && term.length > 1;

    const { data, isFetching, isError, refetch } = useQuery({
        queryKey: ['chat-search', conversationId, term],
        queryFn: () => apiClient.get(`/conversations/${conversationId}/search?q=${encodeURIComponent(term)}`) as Promise<Found>,
        enabled,
        retry: 1,
    });
    const results = useMemo(() => (enabled ? data?.results ?? [] : []), [data, enabled]);
    const current = results[index]?.id ?? null;

    useEffect(() => { setIndex(0); }, [term]);

    // Each result is gone to once: loading older messages must not pull back.
    const arrived = useRef<string | null>(null);
    useEffect(() => {
        if (!current) { arrived.current = null; return; }
        if (arrived.current === `${term}:${current}`) return;
        if (!loadedIds.includes(current)) { bringMessage(current); return; }
        if (scrollToMessage(current)) arrived.current = `${term}:${current}`;
    }, [bringMessage, current, loadedIds, scrollToMessage, term]);

    const start = useCallback(() => setOpen(true), []);
    const close = useCallback(() => {
        Keyboard.dismiss();
        setOpen(false);
        setQuery('');
        onClose();
    }, [onClose]);
    // Newest first: older is one more, newer one less.
    const older = useCallback(() => { Keyboard.dismiss(); setIndex((i) => Math.min(i + 1, results.length - 1)); }, [results.length]);
    const newer = useCallback(() => { Keyboard.dismiss(); setIndex((i) => Math.max(i - 1, 0)); }, []);

    const loading = enabled ? isFetching && !data : false;
    return {
        open, query, setQuery, start, close, older, newer, current,
        term: enabled ? term : '',
        failed: enabled && isError,
        retry: refetch,
        canOlder: index < results.length - 1,
        canNewer: index > 0,
        status: searchStatus({
            query, loading: loading || query.trim() !== term, failed: enabled && isError,
            total: results.length, more: !!data?.more, index,
        }),
    };
}
