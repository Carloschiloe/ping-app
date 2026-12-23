import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { dayBadge } from '../src/components/compromisos/dayBadge';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8');

describe('Hoy — one tab for the day and every commitment', () => {
    const nav = read('navigation/index.tsx');
    const hoy = read('screens/HoyScreen.tsx');
    const row = read('components/compromisos/CommitmentRow.tsx');

    it('the app has three tabs: Chats, Hoy and Perfil', () => {
        const tabs = [...nav.matchAll(/<Tab\.Screen name="(\w+)"/g)].map((m) => m[1]);
        expect(tabs).toEqual(['Chats', 'Hoy', 'Perfil']);
        expect(nav).not.toContain('TaskDashboardScreen');
        expect(nav).not.toContain('InsightsScreen');
    });

    it('splits what I owe from what others owe me', () => {
        expect(hoy).toContain("['mine', 'Yo debo', mineData.pendingCount]");
        expect(hoy).toContain("['theirs', 'Me deben', theirsData.pendingCount]");
    });

    it('groups the list by urgency, with everything in plain sight', () => {
        const mine = ['Esperan tu respuesta', 'Atrasados', 'Hoy', 'Próximos', 'Sin fecha', 'Falta que respondan'];
        const at = mine.map((title) => hoy.indexOf(`title: '${title}', data:`));
        expect(at.every((i) => i > 0)).toBe(true);
        expect([...at].sort((a, b) => a - b)).toEqual(at);
        expect(hoy).toMatch(/key: 'atrasado', title: 'Atrasados'[^}]*tone: 'danger'/);
        expect(hoy).not.toContain('toggleSection');
        expect(hoy).not.toContain('startsOpen');
    });

    it('a long section shows its first few and a line with how many are left; a search never hides any', () => {
        expect(hoy).toContain('const whole = !!query || !!selectedDay');
        expect(hoy).toContain('Ver {s.hidden} más');
    });

    it('the calendar and the filters stay hidden until their buttons are tapped', () => {
        expect(hoy).toContain('const [calendarVisible, setCalendarVisible] = useState(false);');
        expect(hoy).toContain('const strip = calendarVisible && (');
        expect(hoy).toContain("accessibilityLabel={calendarVisible ? 'Ocultar calendario' : 'Ver calendario'}");
        expect(hoy).toContain('{!isSideView && searchVisible && (');
        // Closing the search drops its filters: nothing stays hidden unseen.
        expect(hoy).toContain('if (visible) clearFilters();');
    });

    it('each section is one glass card', () => {
        expect(hoy).toContain('isFirst && styles.bandFirst');
        expect(hoy).toContain('isLast && styles.bandLast');
    });

    it('every row says in words when it is due', () => {
        expect(row).toContain('dueText(c.due_at, isOverdueItem)');
        expect(row).not.toContain('indicatorBar');
    });

    it('finished and cancelled items are one tap away, and a cancel can be undone', () => {
        expect(hoy).toContain('Terminados y cancelados');
        expect(hoy).toContain('onReopen={view === \'historial\' ? handleReopen : undefined}');
        expect(row).toContain("pill('Reactivar', () => onReopen(c.id))");
        expect(hoy).toContain('Cancelado. Lo verás en Terminados y cancelados.');
        expect(hoy).toContain('undo: () => reopenCommitment(id)');
        expect(hoy).toContain('undoToast.undo();');
    });

    it('a meeting from a past day leaves the list instead of turning overdue', () => {
        expect(hoy).toContain('if (classifyMeeting(c) && date < today) return;');
    });

    it('a meeting is closed with "Se hizo" and an undated task still offers "Listo"', () => {
        expect(row).toContain("isMeeting ? 'Se hizo' : 'Listo'");
        expect(row).toContain("const canClose = canAct && primaryAction === 'complete';");
    });

    it('"Me deben" rows offer Recordarle and Ya me lo dio', () => {
        expect(hoy).toContain("onNudge={view === 'theirs' ? handleNudge : undefined}");
        expect(hoy).toContain("onReceived={view === 'theirs' ? handleMarkDone : undefined}");
        expect(hoy).toContain('await Share.share({ message: reminderMessage(c, name) });');
        expect(row).toContain("pill('Recordarle', () => onNudge(c))");
        expect(row).toContain("isOwedToMe && onReceived ? 'Ya me lo dio'");
    });

    it('Ping sits top right like in Chats, with no + button', () => {
        expect(hoy).toContain("onPress={() => openPing('voice')}");
        expect(hoy).toContain('<PingOrb size={44} paused={!isFocused} />');
        expect(hoy).not.toContain('styles.fab');
    });

    it('an empty day says so and shows what comes next', () => {
        expect(hoy).toContain('Hoy estás libre');
        expect(hoy).toContain('Lo próximo:');
    });
});

describe('dayBadge', () => {
    it('names the day in plain words', () => {
        const now = new Date();
        const at = (days: number, h = 10) => { const d = new Date(now); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d.toISOString(); };
        expect(dayBadge(null)).toEqual({ day: 'sin', detail: 'fecha' });
        expect(dayBadge(at(0), now)).toEqual({ day: 'hoy', detail: '10:00' });
        expect(dayBadge(at(-1), now)).toEqual({ day: 'ayer', detail: '10:00' });
        expect(dayBadge(at(1), now)).toEqual({ day: 'mañana', detail: '10:00' });
        expect(dayBadge(at(-400), now).detail).toMatch(/^\d{4}$/);
    });
});

describe('Chat: Agendar from a suggestion keeps its date and assignee', () => {
    const chat = read('screens/ChatScreen.tsx');
    it('maps the camelCase suggestion to the field names the server accepts', () => {
        expect(chat).toContain('due_at: suggestionData.dueAt || null,');
        expect(chat).toContain('assigned_to_user_id: suggestionData.assignedToUserId || null,');
        expect(chat).not.toContain('...suggestionData,\n                                conversation_id');
    });
});

describe('Chat bubbles', () => {
    const item = read('components/MessageItem.tsx');
    it('photos and videos fill the bubble and carry time and ticks on top', () => {
        expect(item).toContain('(isImage || isVideo) ? styles.bubbleVisual');
        expect(item).toContain('metaOnMedia ? styles.metaOverlay');
    });
    it('ticks are large and reactions sit on the bubble edge', () => {
        expect(item).toContain('const TICK_SIZE = 17;');
        expect(item).toMatch(/reactionsContainer: \{[^}]*marginTop: -8/);
    });
});

describe('Reactions and ticks', () => {
    const queries = read('api/query-modules/commitments.ts');
    const item = read('components/MessageItem.tsx');
    it('reactions are saved through the server and shown at once', () => {
        expect(queries).toContain('/messages/${messageId}/reactions`, { reaction: emoji })');
        expect(queries).toContain('onMutate: async ({ messageId, emoji }) => {');
        expect(queries).not.toContain(".from('message_reactions')");
    });
    it('delivery ticks use the drawn DeliveryTicks component', () => {
        expect(item).toContain('<DeliveryTicks');
        expect(item).not.toContain('name="checkmark-done"');
    });
});
