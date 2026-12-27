import { isSameDay } from 'date-fns/isSameDay';
import { isCommitmentOverdue } from './commitmentDisplay';
import { getCommitmentPrimaryAction, isActorRelevantCommitmentItem } from './commitmentPrimaryAction';
import { outcomeOf } from './commitmentOutcome';

const dueOf = (c: any) => (c.due_at ? new Date(c.due_at).getTime() : Infinity);

// The few things worth seeing first: what waits for the user's answer, what
// is late, what is for today and, if there is room, what comes next.
export function importantNow(items: any[], userId: string | null | undefined, max = 3, now: Date = new Date()): any[] {
    const rank = (c: any): number | null => {
        const outcome = outcomeOf(c, now);
        if (c.archived_at || outcome === 'done' || outcome === 'declined') return null;
        if (!isActorRelevantCommitmentItem(c, userId)) return null;
        const action = getCommitmentPrimaryAction(c, userId);
        if (action === 'accept') return 0;
        if (action === 'waiting') return null;
        const day = c.due_at ? new Date(c.due_at) : null;
        // A meeting from a past day is over, not late.
        if (c.type === 'meeting' && day && day < now && !isSameDay(day, now)) return null;
        if (isCommitmentOverdue(c, now)) return 1;
        return day && isSameDay(day, now) ? 2 : day ? 3 : null;
    };
    return items
        .map((c) => ({ c, rank: rank(c) }))
        .filter((x): x is { c: any; rank: number } => x.rank !== null)
        .sort((a, b) => a.rank - b.rank || dueOf(a.c) - dueOf(b.c))
        .slice(0, max)
        .map((x) => x.c);
}
