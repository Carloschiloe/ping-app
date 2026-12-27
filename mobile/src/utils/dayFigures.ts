import { isSameDay } from 'date-fns/isSameDay';
import { startOfDay } from 'date-fns/startOfDay';
import { isCommitmentOverdue } from './commitmentDisplay';
import { getCommitmentPrimaryAction, isActorRelevantCommitmentItem } from './commitmentPrimaryAction';
import { normalizeCommitmentStatus } from './commitmentStatus';

export type DayFigures = { answer: number; late: number; today: number; mine: number; theirs: number; done: number };

const FINISHED = ['resolved', 'cancelled', 'rejected'];

// The person's commitments in numbers, by the same rules that sort them in
// Pendientes, so a figure never disagrees with the list it speaks of.
export function dayFigures(items: any[], userId: string | null | undefined, now: Date = new Date()): DayFigures {
    const figures: DayFigures = { answer: 0, late: 0, today: 0, mine: 0, theirs: 0, done: 0 };
    for (const c of items) {
        const status = normalizeCommitmentStatus(c.status);
        if (status === 'resolved') figures.done += 1;
        if (FINISHED.includes(status)) continue;
        if (c.owner_user_id === userId && c.assigned_to_user_id && c.assigned_to_user_id !== userId) figures.theirs += 1;
        if (!isActorRelevantCommitmentItem(c, userId)) continue;
        const action = getCommitmentPrimaryAction(c, userId);
        if (action === 'accept') { figures.answer += 1; figures.mine += 1; continue; }
        if (c._isAgreementProposal === true || action === 'waiting' || !c.due_at) { figures.mine += 1; continue; }
        const due = new Date(c.due_at);
        // A meeting from a past day is simply over; it is not a debt.
        if (c.type === 'meeting' && due < startOfDay(now)) continue;
        figures.mine += 1;
        if (isCommitmentOverdue(c, now)) figures.late += 1;
        else if (isSameDay(due, now)) figures.today += 1;
    }
    return figures;
}

// The one thing worth saying first, in a few words.
export function dayHeadline({ answer, late, today, mine }: DayFigures): string {
    if (answer > 0) return answer === 1 ? 'Alguien espera tu respuesta' : `${answer} esperan tu respuesta`;
    if (late > 0) return late === 1 ? 'Tienes 1 atrasado' : `Tienes ${late} atrasados`;
    if (today > 0) return today === 1 ? 'Tienes 1 para hoy' : `Tienes ${today} para hoy`;
    return mine > 0 ? 'Hoy estás libre' : 'Todo al día';
}

// The same in the size of a chip, or nothing when nothing is waiting: `spoken`
// is for who listens to the screen.
export function dayChip(figures: DayFigures): { label: string; spoken: string } | null {
    const { answer, late, today } = figures;
    const label = answer > 0 ? answer === 1 ? '1 espera' : `${answer} esperan`
        : late > 0 ? `${late} ${late === 1 ? 'atrasado' : 'atrasados'}`
        : today > 0 ? `${today} para hoy` : null;
    return label ? { label, spoken: dayHeadline(figures) } : null;
}
