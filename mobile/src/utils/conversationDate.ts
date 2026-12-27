import { differenceInCalendarDays } from 'date-fns/differenceInCalendarDays';
import { format } from 'date-fns/format';
import { es } from 'date-fns/locale/es';

// When a chat last moved, as people say it: "14:05", "Ayer", "Lunes", "14 dic".
export function conversationDate(iso: string, now: Date = new Date()): string {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return '';
    const days = differenceInCalendarDays(now, date);
    if (days <= 0) return format(date, 'HH:mm');
    if (days === 1) return 'Ayer';
    if (days < 7) {
        const day = format(date, 'EEEE', { locale: es });
        return day.charAt(0).toUpperCase() + day.slice(1);
    }
    const sameYear = date.getFullYear() === now.getFullYear();
    return format(date, sameYear ? 'd MMM' : 'dd/MM/yy', { locale: es }).replace('.', '');
}
