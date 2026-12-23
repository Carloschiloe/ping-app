import { describe, expect, it } from 'vitest';
import { dueText, newDateText, otherPersonText } from '../src/utils/commitmentWhen';
import { importantNow } from '../src/utils/importantNow';
import { citedCommitments } from '../src/utils/agentChat';
import { awaitingMyAnswer } from '../src/utils/commitmentPrimaryAction';

const now = new Date(2026, 11, 23, 15, 0);
const at = (days: number, h = 10) => new Date(2026, 11, 23 + days, h, 0).toISOString();
const me = 'yo';
const c = (id: string, o: any = {}) => ({
    id, title: id, status: 'accepted', type: 'task', due_at: null, owner_user_id: me, assigned_to_user_id: me, ...o,
});

describe('when something is due, in words', () => {
    it('says the day the way a person would', () => {
        expect(dueText(null, false, now)).toBe('Sin fecha');
        expect(dueText(at(0, 23), false, now)).toBe('Hoy, 23:00');
        expect(dueText(at(1), false, now)).toBe('Mañana, 10:00');
        expect(dueText(at(3), false, now)).toBe('Sábado, 10:00');
        expect(dueText(at(20), false, now)).toBe('12 ene, 10:00');
    });
    it('says how late it is', () => {
        expect(dueText(at(0), true, now)).toBe('Venció hoy a las 10:00');
        expect(dueText(at(-1), true, now)).toBe('Venció ayer');
        expect(dueText(at(-3), true, now)).toBe('Venció hace 3 días');
        expect(dueText(at(-13), true, now)).toBe('Venció el 10 dic');
    });
    it('names the other person only when there is one', () => {
        expect(otherPersonText(c('a'), me)).toBeNull();
        expect(otherPersonText(c('a', { assigned_to_user_id: 'b', assignee: { full_name: 'Beto Rojas' } }), me)).toBe('Beto');
        expect(otherPersonText(c('a', { owner_user_id: 'b', owner: { full_name: 'Beto Rojas' } }), me)).toBe('Para Beto');
    });
    it('says who proposed another date', () => {
        const moved = c('a', { status: 'counter_proposal', proposed_due_at: at(1), assigned_to_user_id: 'b', assignee: { full_name: 'Dani Soto' } });
        expect(newDateText({ ...moved, waiting_on_user_id: me }, me, now)).toBe('Dani propone mañana, 10:00');
        expect(newDateText({ ...moved, waiting_on_user_id: 'b' }, me, now)).toBe('Propusiste mañana, 10:00');
    });
});

describe('what Vorian shows first', () => {
    it('answers, then late, then today, then next; nothing closed, archived or of others', () => {
        const items = [
            c('luego', { due_at: at(2) }), c('hoy', { due_at: at(0, 20) }), c('tarde', { due_at: at(-2) }),
            c('responder', { status: 'proposed', owner_user_id: 'b', due_at: at(5) }),
            c('hecho', { status: 'resolved', due_at: at(0) }), c('guardado', { archived_at: at(-1), due_at: at(0, 20) }),
            c('ajeno', { assigned_to_user_id: 'b', due_at: at(-1) }), c('reunion', { type: 'meeting', due_at: at(-2) }), c('suelto'),
        ];
        expect(importantNow(items, me, 9, now).map((x) => x.id)).toEqual(['responder', 'tarde', 'hoy', 'luego']);
        expect(importantNow(items, me, 3, now)).toHaveLength(3);
    });
    it('an answer shows the commitments it cites, once each', () => {
        const items = [c('a'), c('b')];
        const cite = (sourceId: string, sourceType: any = 'commitment') => ({ sourceId, sourceType });
        expect(citedCommitments([cite('b'), cite('a'), cite('b'), cite('zz'), cite('a', 'message')], items).map((x) => x.id)).toEqual(['b', 'a']);
        expect(citedCommitments(undefined, items)).toEqual([]);
    });
    it('the chat bar counts by the same rule that offers Aceptar', () => {
        expect(awaitingMyAnswer([c('x', { status: 'proposed', owner_user_id: 'b' }), c('y')], me)).toBe(1);
        expect(awaitingMyAnswer([c('x', { status: 'proposed', owner_user_id: 'b' })], null)).toBe(0);
    });
});
