import { describe, expect, it } from 'vitest';
import { dayChip, dayFigures, dayHeadline } from '../src/utils/dayFigures';

const now = new Date(2026, 11, 26, 12);
const at = (day: number, hour = 18) => new Date(2026, 11, day, hour).toISOString();
const task = (over: object) => ({ type: 'task', status: 'accepted', owner_user_id: 'yo', assigned_to_user_id: 'yo', due_at: null, ...over });

describe('the figures of the day', () => {
    it('sort every commitment the way Pendientes does', () => {
        expect(dayFigures([
            task({ status: 'proposed', owner_user_id: 'otro', due_at: at(20) }),
            task({ due_at: at(20) }),
            task({ due_at: at(26) }),
            task({ due_at: at(30) }),
            task({}),
            task({ type: 'meeting', due_at: at(24) }),
            task({ assigned_to_user_id: 'otro' }),
            task({ status: 'resolved' }),
            task({ status: 'cancelled' }),
        ], 'yo', now)).toEqual({ answer: 1, late: 1, today: 1, mine: 5, theirs: 1, done: 1 });
    });

    it('say the most pressing thing first', () => {
        const none = { answer: 0, late: 0, today: 0, mine: 0, theirs: 0, done: 0 };
        expect(dayHeadline(none)).toBe('Todo al día');
        expect(dayHeadline({ ...none, mine: 2 })).toBe('Hoy estás libre');
        expect(dayHeadline({ ...none, late: 1, mine: 1 })).toBe('Tienes 1 atrasado');
        const busy = { ...none, answer: 2, late: 1, today: 3, mine: 6 };
        expect(dayHeadline(busy)).toBe('2 esperan tu respuesta');
        expect(dayChip(busy)).toEqual({ label: '2 esperan', spoken: '2 esperan tu respuesta' });
        expect(dayChip({ ...none, late: 1, mine: 1 })?.label).toBe('1 atrasado');
        expect(dayChip({ ...none, today: 3, mine: 3 })?.label).toBe('3 para hoy');
        expect(dayChip({ ...none, mine: 2 })).toBeNull();
    });
});
