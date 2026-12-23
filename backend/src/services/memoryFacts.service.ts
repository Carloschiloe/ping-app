// M11 — the facts a user told Ping to remember, as one small read/forget
// surface shared by the assistant (what it knows each turn, "olvida eso") and
// the Perfil list. Only the user's own requested facts: derived memories
// (commitment status history) are never shown or forgotten here.
import { supabaseAdmin } from '../lib/supabaseAdmin';
import { AppError } from '../utils/AppError';

export const USER_FACT_PREDICATE = 'user_requested_memory';
export const MAX_USER_FACTS = 40;
// Until 2026-12-23 each new fact hid the one before as 'superseded', though
// nobody asked to replace it. Those are the person's facts too: they see them
// and can forget them.
const KEPT = ['active', 'superseded'];

export interface UserFact {
    id: string;
    text: string;
    createdAt: string;
}

export async function listUserFacts(ownerUserId: string, limit = MAX_USER_FACTS): Promise<UserFact[]> {
    const { data, error } = await supabaseAdmin
        .from('memory_records')
        .select('id, canonical_text, observed_at')
        .eq('owner_user_id', ownerUserId)
        .eq('predicate', USER_FACT_PREDICATE)
        .in('status', KEPT)
        .order('observed_at', { ascending: false })
        .limit(limit);
    if (error) throw new AppError(error.message, 500);
    return (data ?? []).map((row: { id: string; canonical_text: string; observed_at: string }) => ({
        id: row.id,
        text: row.canonical_text,
        createdAt: row.observed_at,
    }));
}

/** The same value without that text, alone or quoted as «…». Short facts must not eat pieces of other words. */
export function withoutText<T>(value: T, text: string): T {
    if (!text) return value;
    if (typeof value === 'string') return (value === text ? '' : value.split(`«${text}»`).join('«»')) as T;
    if (Array.isArray(value)) return value.map((item) => withoutText(item, text)) as T;
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutText(item, text)])) as T;
    }
    return value;
}

// The yes to «¿lo recuerdo?» keeps its own copy of what was going to be remembered.
async function eraseCopies(ownerUserId: string, texts: string[]): Promise<void> {
    const { data, error } = await supabaseAdmin
        .from('agent_authorizations')
        .select('id, frozen_steps')
        .eq('actor_user_id', ownerUserId)
        .in('objective_type', ['remember_fact', 'forget_fact']);
    if (error) throw new AppError(error.message, 500);
    for (const row of data ?? []) {
        const clean = texts.reduce((steps, text) => withoutText(steps, text), row.frozen_steps);
        if (JSON.stringify(clean) === JSON.stringify(row.frozen_steps)) continue;
        const { error: updateError } = await supabaseAdmin
            .from('agent_authorizations').update({ frozen_steps: clean }).eq('id', row.id);
        if (updateError) throw new AppError(updateError.message, 500);
    }
}

type StoredFact = { id: string; owner_user_id: string; canonical_text: string; object_value: string };

// The fact goes last: if something fails, it is still listed and can be forgotten again.
async function eraseFact(fact: StoredFact): Promise<boolean> {
    await eraseCopies(fact.owner_user_id, [...new Set([fact.canonical_text, fact.object_value].filter(Boolean))]);
    const { data, error } = await supabaseAdmin
        .from('memory_records').delete().eq('id', fact.id).eq('owner_user_id', fact.owner_user_id).select('id');
    if (error) throw new AppError(error.message, 500);
    return (data ?? []).length === 1;
}

/** Erases one of the owner's facts for good; false when there was none. */
export async function forgetUserFact(ownerUserId: string, factId: string): Promise<boolean> {
    const { data, error } = await supabaseAdmin
        .from('memory_records')
        .select('id, owner_user_id, canonical_text, object_value')
        .eq('id', factId)
        .eq('owner_user_id', ownerUserId)
        .eq('predicate', USER_FACT_PREDICATE)
        .in('status', KEPT)
        .maybeSingle();
    if (error) throw new AppError(error.message, 500);
    return data ? eraseFact(data as StoredFact) : false;
}

/** What was forgotten when forgetting only hid it. */
export async function eraseForgottenFacts(): Promise<number> {
    const { data, error } = await supabaseAdmin
        .from('memory_records')
        .select('id, owner_user_id, canonical_text, object_value')
        .eq('predicate', USER_FACT_PREDICATE)
        .eq('status', 'deleted')
        .limit(200);
    if (error) throw new AppError(error.message, 500);
    let erased = 0;
    for (const fact of data ?? []) if (await eraseFact(fact as StoredFact)) erased += 1;
    return erased;
}
