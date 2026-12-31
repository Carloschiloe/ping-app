import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { looksLikeTransientCredential } from './synchronization';

// What was written and not sent stays in its chat, also after closing Vorian.
// It belongs to one account and leaves the phone with it.

export type ChatDraft = { text: string; mentionedUserId?: string | null };

const MAX_DRAFTS = 30;
const SAVE_DELAY_MS = 400;
const keyOf = (userId: string) => `vorian.drafts:${userId}`;

let owner: string | null = null;
let drafts: Record<string, ChatDraft> = {};
let loaded = false;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

function save(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!owner) return;
    // Links that carry a password are never stored on the phone.
    const kept = Object.entries(drafts).filter(([, draft]) => !looksLikeTransientCredential(draft.text)).slice(-MAX_DRAFTS);
    AsyncStorage.setItem(keyOf(owner), JSON.stringify(Object.fromEntries(kept))).catch(() => undefined);
}

/** Called with whoever is signed in. Another account never sees these drafts. */
export async function openDrafts(userId: string | null): Promise<void> {
    if (userId === owner) return;
    if (timer) clearTimeout(timer);
    timer = null;
    const leaving = owner;
    owner = userId;
    drafts = {};
    loaded = false;
    tell();
    if (leaving) void AsyncStorage.removeItem(keyOf(leaving)).catch(() => undefined);
    if (!userId) return;
    const raw = await AsyncStorage.getItem(keyOf(userId)).catch(() => null);
    if (owner !== userId) return;
    let stored: Record<string, ChatDraft> = {};
    try { stored = raw ? JSON.parse(raw) : {}; } catch { /* unreadable: start clean */ }
    // Whatever was written while reading is newer.
    drafts = { ...stored, ...drafts };
    loaded = true;
    tell();
}

export const draftOf = (conversationId: string): ChatDraft | undefined => drafts[conversationId];

export function keepDraft(conversationId: string, text: string, mentionedUserId?: string | null): void {
    const before = drafts[conversationId];
    if (!text.trim()) {
        // Nothing written yet is not the same as erased, until they are read.
        if (!loaded || !before) return;
        const { [conversationId]: _gone, ...rest } = drafts;
        drafts = rest;
    } else {
        if (before?.text === text && before.mentionedUserId === mentionedUserId) return;
        const { [conversationId]: _older, ...rest } = drafts;
        drafts = { ...rest, [conversationId]: { text, mentionedUserId } };
    }
    tell();
    if (loaded && !timer) timer = setTimeout(save, SAVE_DELAY_MS);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const useDraftText = (conversationId: string): string | undefined =>
    useSyncExternalStore(subscribe, () => drafts[conversationId]?.text);
