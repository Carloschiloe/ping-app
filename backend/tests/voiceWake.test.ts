import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VOICE_WAKE_SOURCE } from '../src/services/m8VoiceWake';
import { getM8LiveVoiceClientHtml } from '../src/services/m8LiveVoiceClient.service';
import { getM8LiveVoiceGeminiClientHtml } from '../src/services/m8LiveVoiceGeminiClient.service';
import { summaryNote } from '../src/services/assistant/assistantInitiative.service';

const LATER = 'En diez minutos te vuelvo a preguntar.';
function page(cfg: object, state = { speaking: false, hearing: false, spoke: 1 }) {
    const posts: string[] = [];
    const last = vi.fn();
    const api = new Function('cfg', 'post', 'sayLast', 'state', `
        let closed=false,failed=false,lastExchangeAt=Date.now();
        const inExchange=()=>state.speaking,hearing=()=>state.hearing,telemetry=()=>{};
        ${VOICE_WAKE_SOURCE.replace('audioResponseCount>0', 'state.spoke>0')}
        return {wakeAnswer,wakeQuestion,takeWake,wakeTouched};`)(cfg, (m: any) => posts.push(m.type), last, state);
    return { ...api, posts, last, state };
}
const cfg = { wake: { question: 'Buenos días Carlos. ¿Te cuento tu día?', later: LATER }, briefing: 'Hoy tienes una reunión.' };

describe('the alarm asks, waits ten seconds and comes back', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });

    it('nobody answers in ten seconds after the question: says so once and asks to ring again', () => {
        const p = page(cfg, { speaking: true, hearing: false, spoke: 1 });
        expect(p.wakeQuestion()).toBe(cfg.wake.question);
        vi.advanceTimersByTime(30_000);
        expect(p.last).not.toHaveBeenCalled();
        p.state.speaking = false;
        vi.advanceTimersByTime(9_000);
        expect(p.last).not.toHaveBeenCalled();
        vi.advanceTimersByTime(2_000);
        expect(p.last).toHaveBeenCalledWith(LATER, 'wake_unanswered');
        vi.advanceTimersByTime(60_000);
        expect(p.last).toHaveBeenCalledTimes(1);
        expect(p.posts).toEqual(['snooze']);
    });

    it('someone talking is given time to finish; a television is not waited for forever', () => {
        const p = page(cfg, { speaking: false, hearing: true, spoke: 1 });
        p.wakeQuestion();
        vi.advanceTimersByTime(20_000);
        expect(p.last).not.toHaveBeenCalled();
        vi.advanceTimersByTime(6_000);
        expect(p.last).toHaveBeenCalledTimes(1);
    });

    it('understands yes, no and later; anything else goes to the assistant', () => {
        const { wakeAnswer } = page(cfg);
        for (const t of ['Sí', 'sí, cuéntame', 'Ya, dale', 'Cuéntame mi día', 'ok', 'Buenos días Vorian, sí por favor', 'Hola Vorian', 'Dime']) expect(wakeAnswer(t), t).toBe('tell');
        for (const t of ['No', 'no gracias', 'Cállate']) expect(wakeAnswer(t), t).toBe('no');
        for (const t of ['Más tarde', 'ahora no', 'todavía no', 'en un rato', 'no, después', 'Déjame dormir', 'en cinco minutos']) expect(wakeAnswer(t), t).toBe('later');
        for (const t of ['¿Qué hora es?', 'Agenda una reunión mañana a las diez', 'Sí, pero primero mándale un mensaje a Juan', '']) expect(wakeAnswer(t), t).toBeNull();
    });

    it('each answer does what was asked, only the first time', () => {
        const yes = page(cfg); yes.wakeQuestion();
        expect(yes.takeWake('sí')).toEqual({ text: 'Hoy tienes una reunión.', end: false });
        expect(yes.takeWake('sí')).toBeNull();
        expect(yes.posts).toEqual(['wake_answered']);
        const noSummary = page({ wake: cfg.wake }); noSummary.wakeQuestion();
        expect(noSummary.takeWake('sí')).toEqual({ ask: '¿Qué tengo para hoy?' });
        const later = page(cfg); later.wakeQuestion();
        expect(later.takeWake('más tarde')).toEqual({ text: LATER, end: true });
        expect(later.posts).toEqual(['snooze']);
        const no = page(cfg); no.wakeQuestion();
        expect(no.takeWake('no')).toMatchObject({ end: true });
        expect(no.posts).toEqual(['wake_answered']);
        const other = page(cfg); other.wakeQuestion();
        expect(other.takeWake('¿Qué hora es?')).toBeNull();
        expect(other.posts).toEqual(['wake_answered']);
    });

    it('without the alarm nothing changes, also for the apps already installed', () => {
        const p = page({ briefing: 'Hoy…' });
        expect(p.wakeQuestion()).toBe('');
        expect(p.takeWake('sí')).toBeNull();
        vi.advanceTimersByTime(120_000);
        expect(p.last).not.toHaveBeenCalled();
        expect(p.posts).toEqual([]);
    });

    it('both voices carry it, and the summary does not greet twice', () => {
        process.env.PING_ENVIRONMENT = 'production';
        process.env.M8_LIVE_VOICE_ENABLED = 'true';
        for (const html of [getM8LiveVoiceGeminiClientHtml('n'), getM8LiveVoiceClientHtml('n')]) {
            expect(html).toContain(VOICE_WAKE_SOURCE);
            expect(html).toContain('const sayLast=');
            expect(html).toContain('takeWake(selected');
            expect(html.match(/wakeTouched\(\)/g)!.length).toBe(2);
            expect(() => new Function(html.slice(html.indexOf('(function(){'), html.lastIndexOf('})();') + 5))).not.toThrow();
        }
        const input = { firstName: 'Ana', hour: 8, evening: false, hasAgenda: true };
        expect(summaryNote(input)).toContain('Empieza con «');
        expect(summaryNote({ ...input, greeted: true })).not.toContain('Empieza con «');
    });
});
