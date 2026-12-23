import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PendingMessage } from '../hooks/useOfflineSync';
import { OFFLINE_QUEUE_KEY, sanitizePendingQueue, serializePendingQueue } from './synchronization';

// Older clients rewrite their own key as a flat array during startup.
export const ACCOUNT_QUEUE_KEY = OFFLINE_QUEUE_KEY + ':v2';

// Older builds stripped the owner from every message. Keep their unclaimed
// data until sign-out/expiry, but never guess its owner and send it.
type Archive = {
    version: 2;
    unclaimed: unknown[];
    accounts: { owner: string; items: unknown[] }[];
};

function readArchive(raw: string | null): Archive {
    const data = raw === null ? [] : JSON.parse(raw);
    if (Array.isArray(data)) return { version: 2, unclaimed: data, accounts: [] };
    if (data?.version !== 2 || !Array.isArray(data.unclaimed) || !Array.isArray(data.accounts)) {
        throw new Error('Unknown offline message format');
    }
    // Never reinterpret a contradictory owner, or select just the first of
    // two account groups and overwrite the second one on the next save.
    const owners = new Set<string>();
    for (const entry of data.accounts) {
        if (typeof entry?.owner !== 'string' || !entry.owner.trim() || owners.has(entry.owner)
            || !Array.isArray(entry.items)
            || entry.items.some((row: { userId?: unknown } | null) => row?.userId != null && row.userId !== entry.owner)) {
            throw new Error('Inconsistent offline message ownership');
        }
        owners.add(entry.owner);
    }
    return data;
}

async function loadArchive(): Promise<Archive> {
    const current = readArchive(await AsyncStorage.getItem(ACCOUNT_QUEUE_KEY));
    let raw: string | null;
    try {
        raw = await AsyncStorage.getItem(OFFLINE_QUEUE_KEY);
    } catch {
        // The account-scoped archive remains usable even if the legacy key
        // cannot be read. Keep it writable and leave the legacy key untouched.
        return current;
    }
    if (raw === null) return current;
    let previous: Archive;
    try {
        previous = readArchive(raw);
    } catch {
        // Unknown legacy data cannot be assigned or overwritten safely.
        return current;
    }
    // Copy first. If interrupted before removal, merge the same records once.
    // Never deduplicate across different owners or infer an owner.
    function merge(first: unknown[], second: unknown[]) {
        const rows = new Map<string, unknown>();
        for (const item of [...first, ...second]) {
            const id = (item as { clientMessageId?: string } | null)?.clientMessageId;
            rows.set(id ? 'id:' + id : 'raw:' + JSON.stringify(item), item);
        }
        return [...rows.values()];
    }
    current.unclaimed = merge(previous.unclaimed, current.unclaimed);
    for (const entry of previous.accounts) {
        const account = current.accounts.find(row => row.owner === entry.owner);
        if (account) account.items = merge(entry.items, account.items);
        else current.accounts.push(entry);
    }
    try {
        await AsyncStorage.setItem(ACCOUNT_QUEUE_KEY, JSON.stringify(current));
    } catch {
        // Preserve the old key. The already valid v2 archive can still accept
        // new messages while a later load retries this migration.
        return readArchive(await AsyncStorage.getItem(ACCOUNT_QUEUE_KEY));
    }
    try {
        await eraseQueue(OFFLINE_QUEUE_KEY);
    } catch {
        // A stale owned copy could resurrect an already discarded or sent
        // message. Keep the migrated archive on disk until cleanup succeeds.
        if (previous.accounts.length) throw new Error('Incomplete offline queue migration');
    }
    return current;
}

// Serialize local reads, writes and sign-out so a delayed write cannot revive
// a cleared queue. All mounted chats of the same account share one snapshot.
let tail = Promise.resolve();
function ordered(job: () => Promise<void>) {
    const result = tail.then(job);
    tail = result.catch(() => undefined);
    return result;
}

let active: OfflineQueue | null = null;
const empty: PendingMessage[] = [];
const listeners = new Set<() => void>();
function notify() { listeners.forEach(listener => listener()); }
export function subscribeOfflineQueue(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
export function offlineSnapshot(owner: string | null) {
    return active && active.owner === owner ? active.items : empty;
}

type NewPendingMessage = Omit<PendingMessage, 'retryCount' | 'createdAt' | 'state'> & Partial<Pick<PendingMessage, 'state'>>;

/**
 * Keeps a message to send later, for the account that wrote it, even if its
 * chat was already closed. Says whether it was kept.
 */
export function enqueueOfflineMessage(message: NewPendingMessage): boolean {
    const store = active;
    if (!store || !message.userId || store.owner !== message.userId) return false;
    store.change((items) => [...items, {
        state: 'pending', ...message, retryCount: 0, createdAt: new Date().toISOString(),
    }]);
    return store.items.some((item) => item.clientMessageId === message.clientMessageId);
}

export function openOfflineQueue(owner: string) {
    if (active?.owner === owner) return active;
    const store = new OfflineQueue(owner);
    active = store;
    store.load();
    notify();
    return store;
}

class OfflineQueue {
    items: PendingMessage[] = [];
    syncing = false;
    private archive: Archive | null = null;
    private dirty = false;
    private writing = false;

    constructor(readonly owner: string) {}

    current() { return this === active; }

    private normalize(items: unknown[]) {
        return sanitizePendingQueue(items).map(item => ({ ...item, userId: this.owner }));
    }

    load() {
        void ordered(async () => {
            const archive = await loadArchive();
            if (!this.current() && !this.dirty) return;
            const rows = archive.accounts.find(entry => entry.owner === this.owner)?.items ?? [];
            this.archive = archive;
            this.items = this.normalize([...rows, ...this.items]);
            if (this.dirty) await this.write(archive);
            if (this.current()) notify();
        }).catch(() => {
            // A read failure is not an empty queue. Leave the disk untouched.
            console.warn('[OfflineSync] Unable to restore local messages');
        });
    }

    change(update: (items: PendingMessage[]) => PendingMessage[]) {
        if (!this.current()) return;
        this.items = this.normalize(update(this.items));
        this.dirty = true;
        this.persist();
        notify();
    }

    private persist() {
        const archive = this.archive;
        if (!archive || this.writing) return;
        this.writing = true;
        void ordered(() => this.write(archive))
            .catch(() => console.warn('[OfflineSync] Unable to persist local messages'));
    }

    private async write(archive: Archive) {
        this.writing = false;
        this.dirty = false;
        const accounts = archive.accounts.filter(entry => entry.owner !== this.owner)
            .map(entry => ({ owner: entry.owner, items: sanitizePendingQueue(entry.items) }))
            .filter(entry => entry.items.length);
        const items = JSON.parse(serializePendingQueue(this.items));
        if (items.length) accounts.push({ owner: this.owner, items });
        const unclaimed = sanitizePendingQueue(archive.unclaimed);
        if (accounts.length || unclaimed.length) {
            await AsyncStorage.setItem(ACCOUNT_QUEUE_KEY, JSON.stringify({ version: 2, unclaimed, accounts }));
        } else {
            await AsyncStorage.removeItem(ACCOUNT_QUEUE_KEY);
        }
    }
}

async function eraseQueue(key: string) {
    try {
        await AsyncStorage.removeItem(key);
    } catch {
        // After a confirmed copy or on sign-out, both readers accept [].
        // If overwriting also fails, propagate the failure to the auth layer.
        await AsyncStorage.setItem(key, '[]');
    }
}

export async function clearOfflineMessageQueue() {
    active = null;
    notify();
    await ordered(async () => {
        try { await eraseQueue(OFFLINE_QUEUE_KEY); }
        finally { await eraseQueue(ACCOUNT_QUEUE_KEY); }
    });
}
