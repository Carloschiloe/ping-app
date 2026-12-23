import { describe, expect, it } from 'vitest';
import { remindersFor, reminderText, reminderWindow, type DueCommitment } from '../src/utils/dueReminders';

const DUE = Date.parse('2026-12-23T18:00:00.000Z'); // 15:00 in Chile
const MIN = 60_000;
const at = (minutesBefore: number) => DUE - minutesBefore * MIN;
const task = (over: Partial<DueCommitment> = {}): DueCommitment => ({
    id: 'c1', title: 'Pagar la luz', type: 'task', owner_user_id: 'carlos', assigned_to_user_id: null,
    due_at: new Date(DUE).toISOString(), created_at: '2026-12-20T00:00:00.000Z', ...over,
});

describe('when a reminder goes out', () => {
    it('does not depend on the exact minute', () => {
        expect(reminderWindow(task(), at(31))).toBeNull();
        expect(reminderWindow(task(), at(30))).toBe('30min');
        expect(reminderWindow(task(), at(17))).toBe('30min');
        expect(reminderWindow(task(), at(7))).toBeNull();
        expect(reminderWindow(task(), at(5))).toBe('5min');
        expect(reminderWindow(task(), at(2))).toBe('5min');
        expect(reminderWindow(task(), at(0))).toBe('exact');
    });

    it('still arrives after a night with the server asleep, but not days later', () => {
        expect(reminderWindow(task(), at(-6 * 60))).toBe('exact');
        expect(reminderWindow(task(), at(-9 * 60))).toBeNull();
    });

    it('does not repeat what the person has just written down', () => {
        const justCreated = task({ created_at: new Date(at(20)).toISOString() });
        expect(reminderWindow(justCreated, at(19))).toBeNull();
        expect(reminderWindow(justCreated, at(5))).toBe('5min');
        expect(reminderWindow(task({ created_at: new Date(at(-10)).toISOString() }), at(-11))).toBeNull();
    });
});

describe('who is reminded', () => {
    const people = (c: DueCommitment, minutesBefore: number, participants: string[] = []) =>
        remindersFor(c, participants, at(minutesBefore)).map((r) => r.userId);

    it('my own task: me', () => expect(people(task(), 30)).toEqual(['carlos']));

    it('a task given to someone: that person; who asked, only when the time comes', () => {
        const given = task({ assigned_to_user_id: 'ale' });
        expect(people(given, 30)).toEqual(['ale']);
        expect(people(given, 5)).toEqual(['ale']);
        expect(remindersFor(given, [], at(0))).toMatchObject([{ userId: 'ale', owedBy: null }, { userId: 'carlos', owedBy: 'ale' }]);
    });

    it('a meeting: everybody, once each', () => {
        const meeting = task({ type: 'meeting', assigned_to_user_id: 'ale' });
        expect(people(meeting, 30, ['carlos', 'ale', 'emi'])).toEqual(['carlos', 'ale', 'emi']);
    });
});

describe('what it says', () => {
    const text = (c: DueCommitment, minutesBefore: number, index = 0, name: string | null = null) =>
        reminderText(remindersFor(c, [], at(minutesBefore))[index], at(minutesBefore), 'America/Santiago', name);

    it('says the minutes really left', () => {
        expect(text(task(), 30)).toEqual({ title: '⏰ En 30 minutos: Pagar la luz', body: 'A las 15:00.' });
        expect(text(task(), 22).title).toBe('⏰ En 22 minutos: Pagar la luz');
        expect(text(task(), 1).title).toBe('🚨 En 1 minuto: Pagar la luz');
        expect(text(task(), 0).title).toBe('🔔 Ahora: Pagar la luz');
    });

    it('never says «now» when it is late', () => {
        expect(text(task(), -60)).toEqual({ title: '⏰ Ya era la hora: Pagar la luz', body: 'Era hoy a las 15:00.' });
    });

    it('tells who asked whose turn it is', () => {
        expect(text(task({ assigned_to_user_id: 'ale' }), 0, 1, 'Alejandra'))
            .toEqual({ title: '🔔 Te deben: Pagar la luz', body: 'Le toca a Alejandra. A las 15:00.' });
    });
});
