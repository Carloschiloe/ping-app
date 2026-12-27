import { differenceInCalendarDays } from 'date-fns/differenceInCalendarDays';
import { format } from 'date-fns/format';
import { isSameDay } from 'date-fns/isSameDay';
import { isSameYear } from 'date-fns/isSameYear';
import { es } from 'date-fns/locale/es';

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// When something is due, the way a person would say it. One short line, the
// same in every list, so nobody has to work out a date.
export function dueText(iso?: string | null, overdue = false, now: Date = new Date()): string {
    if (!iso) return 'Sin fecha';
    const date = new Date(iso);
    const time = format(date, 'HH:mm');
    const days = differenceInCalendarDays(date, now);
    if (overdue) {
        if (days === 0) return `Venció hoy a las ${time}`;
        if (days === -1) return 'Venció ayer';
        if (days > -7) return `Venció hace ${-days} días`;
        return `Venció el ${format(date, isSameYear(date, now) ? 'd MMM' : 'd MMM yyyy', { locale: es }).replace('.', '')}`;
    }
    if (isSameDay(date, now)) return `Hoy, ${time}`;
    if (days === 1) return `Mañana, ${time}`;
    if (days === -1) return `Ayer, ${time}`;
    if (days > 1 && days < 7) return `${capitalize(format(date, 'EEEE', { locale: es }))}, ${time}`;
    const day = format(date, isSameYear(date, now) || (days > 0 && days < 60) ? 'd MMM' : 'd MMM yyyy', { locale: es }).replace('.', '');
    return `${day}, ${time}`;
}

const firstName = (name?: string | null) => name?.trim().split(/\s+/)[0] || null;

// Who is on the other side, from where the user stands. Nothing when it is
// only their own: saying "tuyo" on every row is noise.
export function otherPersonText(c: any, userId?: string | null): string | null {
    const mine = c.owner_user_id === userId;
    const forMe = c.assigned_to_user_id === userId || !c.assigned_to_user_id;
    if (mine && forMe) return null;
    if (mine) return firstName(c.assignee?.full_name);
    const owner = firstName(c.owner?.full_name);
    return forMe && owner ? `Para ${owner}` : owner;
}

// Someone asked to move the date: who and to when.
export function newDateText(c: any, userId?: string | null, now: Date = new Date()): string | null {
    if (c.status !== 'counter_proposal' || !c.proposed_due_at) return null;
    const said = dueText(c.proposed_due_at, false, now);
    const when = said.charAt(0).toLowerCase() + said.slice(1);
    const answersMe = (c.waiting_on_user_id ?? c.owner_user_id) === userId;
    if (!answersMe) return `Propusiste ${when}`;
    const other = firstName(c.owner_user_id === userId ? c.assignee?.full_name : c.owner?.full_name);
    return `${other || 'Te'} propone${other ? '' : 'n'} ${when}`;
}
