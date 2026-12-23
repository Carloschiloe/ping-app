// Which reminder of a commitment is due now, for whom, and what it says.
// Decided from the time left and not from the exact minute: the free server
// sleeps and restarts, and a reminder must survive that.

const MINUTE = 60_000;

/** How late a missed reminder is still worth sending. Covers a night with the server asleep. */
export const LATE_LIMIT_MS = 8 * 60 * MINUTE;
/** The earliest reminder goes out this long before. */
export const FIRST_REMINDER_MS = 30 * MINUTE;
const LAST_CALL_MS = 5 * MINUTE;
/** With less than this left, the 30-minute one would arrive on top of the 5-minute one. */
const FIRST_REMINDER_ENDS_MS = 10 * MINUTE;
const STILL_NOW_MS = 2 * MINUTE;

export type ReminderWindow = '30min' | '5min' | 'exact';

export interface DueCommitment {
    id: string;
    title: string;
    type?: string | null;
    owner_user_id: string;
    assigned_to_user_id?: string | null;
    proposal_id?: string | null;
    due_at: string;
    created_at?: string | null;
}

export interface Reminder {
    commitment: DueCommitment;
    userId: string;
    window: ReminderWindow;
    /** Someone else has to do it; this person is waiting for it. */
    owedBy: string | null;
}

export function reminderWindow(commitment: Pick<DueCommitment, 'due_at' | 'created_at'>, now: number): ReminderWindow | null {
    const due = Date.parse(commitment.due_at);
    const left = due - now;
    if (Number.isNaN(left) || left > FIRST_REMINDER_MS || left < -LATE_LIMIT_MS) return null;
    // Written down when that moment had already gone by: the person just did it.
    const created = commitment.created_at ? Date.parse(commitment.created_at) : -Infinity;
    if (left > FIRST_REMINDER_ENDS_MS) return created <= due - FIRST_REMINDER_MS ? '30min' : null;
    if (left > LAST_CALL_MS) return null;
    if (left > 0) return created <= due - LAST_CALL_MS ? '5min' : null;
    return created <= due ? 'exact' : null;
}

/** `participants`: who said yes to it, when it was agreed between several. */
export function remindersFor(commitment: DueCommitment, participants: string[], now: number): Reminder[] {
    const window = reminderWindow(commitment, now);
    if (!window || !commitment.owner_user_id) return [];
    const { owner_user_id: owner, assigned_to_user_id: assignee } = commitment;

    // Everybody goes to a meeting.
    if (commitment.type === 'meeting') {
        const people = new Set([owner, assignee, ...participants].filter((id): id is string => !!id));
        return [...people].map((userId) => ({ commitment, userId, window, owedBy: null }));
    }

    const doer = assignee || owner;
    const reminders: Reminder[] = [{ commitment, userId: doer, window, owedBy: null }];
    // Who asked for it hears once, when the time comes.
    if (owner !== doer && window === 'exact') reminders.push({ commitment, userId: owner, window, owedBy: doer });
    return reminders;
}

function clock(date: Date, timezone: string, options: Intl.DateTimeFormatOptions): string {
    try {
        return new Intl.DateTimeFormat('es-CL', { ...options, timeZone: timezone }).format(date);
    } catch {
        return new Intl.DateTimeFormat('es-CL', { ...options, timeZone: 'America/Santiago' }).format(date);
    }
}

export function reminderText(reminder: Reminder, now: number, timezone: string, owedByName: string | null): { title: string; body: string } {
    const { commitment, owedBy } = reminder;
    const due = new Date(commitment.due_at);
    const left = due.getTime() - now;
    const time = clock(due, timezone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const day = (date: Date) => clock(date, timezone, { year: 'numeric', month: '2-digit', day: '2-digit' });
    const late = left < -STILL_NOW_MS;
    const when = late
        ? `Era ${day(due) === day(new Date(now)) ? 'hoy' : 'ayer'} a las ${time}.`
        : `A las ${time}.`;

    if (owedBy) {
        return { title: `🔔 Te deben: ${commitment.title}`, body: `Le toca a ${owedByName || 'la otra persona'}. ${when}` };
    }
    if (late) return { title: `⏰ Ya era la hora: ${commitment.title}`, body: when };
    if (left <= 0) return { title: `🔔 Ahora: ${commitment.title}`, body: when };
    const minutes = Math.ceil(left / MINUTE);
    const icon = reminder.window === '5min' ? '🚨' : '⏰';
    return { title: `${icon} En ${minutes} ${minutes === 1 ? 'minuto' : 'minutos'}: ${commitment.title}`, body: when };
}
