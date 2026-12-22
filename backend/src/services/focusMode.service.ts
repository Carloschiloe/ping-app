import { supabaseAdmin } from '../lib/supabaseAdmin';

// «Modo foco»: until this time, what other people send arrives without a
// notice. Calls, the day's summary and the person's own reminders still sound.

export const MAX_FOCUS_MINUTES = 240;

export async function setFocus(userId: string, minutes: number): Promise<string | null> {
    const until = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
    const { data, error } = await supabaseAdmin
        .from('profiles').update({ focus_until: until }).eq('id', userId).select('id');
    if (error) throw error;
    // No row changed: never tell the phone it is on.
    if (!data?.length) throw new Error('Focus not saved');
    return until;
}

export async function getFocus(userId: string): Promise<string | null> {
    const { data, error } = await supabaseAdmin.from('profiles').select('focus_until').eq('id', userId).maybeSingle();
    if (error) throw error;
    const until = data?.focus_until as string | null | undefined;
    return until && Date.parse(until) > Date.now() ? until : null;
}

/** The people who can get a notice now. If it cannot be known, everyone is notified. */
export async function withoutPeopleInFocus(userIds: string[]): Promise<Set<string>> {
    const all = new Set(userIds);
    if (all.size === 0) return all;
    try {
        const { data, error } = await supabaseAdmin
            .from('profiles').select('id').in('id', [...all]).gt('focus_until', new Date().toISOString());
        if (error) {
            console.warn('[Focus] Could not check, notifying everyone', { code: error.code });
            return all;
        }
        for (const row of data || []) all.delete(row.id);
    } catch {
        console.warn('[Focus] Could not check, notifying everyone');
    }
    return all;
}
