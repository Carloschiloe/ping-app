import { useState, useEffect, useCallback, useRef, useSyncExternalStore } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useAuth } from '../context/AuthContext';
import { offlineSnapshot, openOfflineQueue, subscribeOfflineQueue } from '../utils/offlineQueueStorage';
import {
    OfflineAttachment,
    PendingSyncState,
    SyncResult,
} from '../utils/synchronization';

export interface PendingMessage {
    id: string; // temp local id
    conversationId: string | null;
    userId: string | null;
    text: string;
    mediaUri?: string | null;
    mediaType?: 'image' | 'audio' | 'video' | 'document';
    attachment?: OfflineAttachment | null;
    meta?: any;
    replyToId?: string | null;
    mentionedUserId?: string | null;
    retryCount: number;
    createdAt: string;
    clientMessageId: string;
    state: PendingSyncState;
    lastError?: string | null;
    nextAttemptAt?: string | null;
}

// After this many automatic attempts a message stops retrying on its own and
// shows "No se envió", so the person decides to retry or discard it.
const MAX_AUTO_ATTEMPTS = 5;

export const useOfflineSync = (onSyncNow?: (msg: PendingMessage) => Promise<SyncResult>) => {
    const [isConnected, setIsConnected] = useState<boolean | null>(true);
    const owner = useAuth().user?.id ?? null;
    const queue = useSyncExternalStore(subscribeOfflineQueue, () => offlineSnapshot(owner));
    const storeRef = useRef<ReturnType<typeof openOfflineQueue> | null>(null);
    useEffect(() => {
        if (!owner) return;
        storeRef.current = openOfflineQueue(owner);
        return () => { storeRef.current = null; };
    }, [owner]);

    const setQueue = useCallback((update: (items: PendingMessage[]) => PendingMessage[]) => {
        const store = storeRef.current;
        if (store && store.owner === owner) store.change(update);
    }, [owner]);

    // Listen to network changes.
    useEffect(() => {
        const unsubscribe = NetInfo.addEventListener(state => {
            setIsConnected(state.isConnected);
        });
        return () => unsubscribe();
    }, []);

    // Only one chat may drain this account's queue at a time.
    const syncQueue = useCallback(async () => {
        const store = storeRef.current;
        if (!store || !store.current() || store.owner !== owner || store.items !== queue
            || store.syncing || !isConnected || queue.length === 0 || !onSyncNow) return;
        store.syncing = true;
        
        const toDelete: string[] = [];

        for (const msg of queue) {
            if (!store.current() || storeRef.current !== store || msg.userId !== owner) break;
            if (!store.items.some(item => item.id === msg.id)) continue;
            if (msg.state === 'rejected') continue;
            if (msg.nextAttemptAt && new Date(msg.nextAttemptAt).getTime() > Date.now()) continue;
            try {
                setQueue((current) => current.map((item) =>
                    item.id === msg.id ? { ...item, state: 'syncing' } : item
                ));
                const result = await onSyncNow(msg);
                if (!store.current()) break;
                if (result.state === 'confirmed') {
                    toDelete.push(msg.id);
                } else {
                    store.change((current) => current.map((item) => {
                        if (item.id !== msg.id) return item;
                        const retryCount = item.retryCount + 1;
                        const gaveUp = result.state === 'result_unknown' && retryCount >= MAX_AUTO_ATTEMPTS;
                        return {
                            ...item,
                            state: gaveUp ? 'rejected' : result.state,
                            lastError: result.error,
                            retryCount,
                            nextAttemptAt: result.state === 'result_unknown' && !gaveUp
                                ? new Date(Date.now() + Math.min(30000, 1000 * (2 ** retryCount))).toISOString()
                                : null,
                        };
                    }));
                }
            } catch {
                const retryAt = (retryCount: number) =>
                    new Date(Date.now() + Math.min(30000, 1000 * (2 ** retryCount))).toISOString();
                store.change((current) => current.map((item) =>
                    item.id === msg.id
                        ? {
                            ...item,
                            state: item.retryCount + 1 >= MAX_AUTO_ATTEMPTS ? 'rejected' : 'result_unknown',
                            lastError: 'Resultado desconocido',
                            retryCount: item.retryCount + 1,
                            nextAttemptAt: retryAt(item.retryCount + 1),
                        }
                        : item
                ));
            }
        }

        if (toDelete.length > 0) {
            store.change(prev => prev.filter(m => !toDelete.includes(m.id)));
        }
        store.syncing = false;
    }, [queue, isConnected, onSyncNow, owner, setQueue]);

    // Auto-sync when connected
    useEffect(() => {
        if (isConnected && queue.length > 0) {
            const nextAttempt = queue
                .filter((item) => item.state !== 'rejected')
                .map((item) => item.nextAttemptAt ? new Date(item.nextAttemptAt).getTime() : Date.now())
                .sort((a, b) => a - b)[0];
            if (nextAttempt === undefined) return;
            const timer = setTimeout(syncQueue, Math.max(0, nextAttempt - Date.now()));
            return () => clearTimeout(timer);
        }
    }, [isConnected, queue, syncQueue]);

    const addToQueue = useCallback((msg: Omit<PendingMessage, 'retryCount' | 'createdAt' | 'state'>) => {
        const newMsg: PendingMessage = {
            ...msg,
            retryCount: 0,
            createdAt: new Date().toISOString(),
            state: 'pending',
        };
        if (owner && msg.userId === owner) setQueue(prev => [...prev, newMsg]);
    }, [owner, setQueue]);

    const retryNow = useCallback((id: string) => {
        setQueue(prev => prev.map(item => item.id === id
            ? { ...item, state: 'pending', retryCount: 0, nextAttemptAt: null, lastError: null }
            : item));
    }, [setQueue]);

    const discard = useCallback((id: string) => {
        setQueue(prev => prev.filter(item => item.id !== id));
    }, [setQueue]);

    return {
        isConnected,
        queue,
        addToQueue,
        syncQueue,
        retryNow,
        discard,
    };
};
