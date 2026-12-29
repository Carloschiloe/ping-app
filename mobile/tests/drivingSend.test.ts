import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readAnswer } from '../src/utils/drivingScript';
import { readCallRequest, readDecision, readSendRequest, readWho } from '../src/utils/drivingSend';
import { handsFreeCallOpened, placeHandsFreeCall, setCallOpener } from '../src/utils/handsFreeCall';

const c = (name: string) => ({ conversationId: name, name });
const all = [c('Ana Pérez'), c('Emi'), c('alejandra'), c('Juan Soto'), c('Juan Díaz'), c('Familia Díaz'), c('Los Primos')];
const read = (said: string) => {
    const r: any = readSendRequest(said, all);
    return [r.kind, r.contact?.name ?? r.options?.map((o: any) => o.name).join('/') ?? '', r.text ?? ''];
};

describe('driving mode: a message understood on the phone, without AI', () => {
    it.each([
        ['dile a Ana que voy atrasado', 'to', 'Ana Pérez', 'Voy atrasado'],
        ['Dile a Ana Pérez que llego más tarde.', 'to', 'Ana Pérez', 'Llego más tarde.'],
        ['mándale un mensaje a Emy diciendo que ya salí', 'to', 'Emi', 'Ya salí'],
        ['por favor envíale un mensaje a Alejandra que diga compra pan', 'to', 'alejandra', 'Compra pan'],
        ['quiero mandarle un mensaje a Emi', 'to', 'Emi', ''],
        ['escríbele a Emi: estoy en la puerta', 'to', 'Emi', 'Estoy en la puerta'],
        ['dile a Emi que me llame', 'to', 'Emi', 'Que me llame'],
        ['dile a Emi que me voy', 'to', 'Emi', 'Me voy'],
        ['avísale al grupo Familia Díaz que llegué', 'to', 'Familia Díaz', 'Llegué'],
        ['avisa a los primos que llegué', 'to', 'Los Primos', 'Llegué'],
        ['pregúntale a Emi si viene', 'to', 'Emi', ''],
        ['dile a Juan que sí', 'which', 'Juan Soto/Juan Díaz', 'Sí'],
        ['dile a Juan Díaz que sí', 'to', 'Juan Díaz', 'Sí'],
        ['dile a Rodrigo que sí', 'who', '', 'Sí'],
        ['manda un mensaje', 'who', '', ''],
        ['qué tengo hoy', 'none', '', ''],
        ['agenda una reunión mañana', 'none', '', ''],
    ])('"%s"', (said, kind, name, text) => expect(read(said)).toEqual([kind, name, text]));

    it('finds who was meant after asking', () => {
        const juans = [c('Juan Soto'), c('Juan Díaz')];
        expect(readWho('a Emi', all).map((x) => x.name)).toEqual(['Emi']);
        expect(readWho('el segundo', juans).map((x) => x.name)).toEqual(['Juan Díaz']);
        expect(readWho('Juan Soto', juans).map((x) => x.name)).toEqual(['Juan Soto']);
        expect(readWho('a nadie', all)).toEqual([]);
    });

    it('sends only with a clear yes, and takes corrections', () => {
        const d = (said: string) => readDecision(readAnswer(said));
        for (const yes of ['Sí', 'dale', 'sí, envíalo', 'sí mándaselo', 'envíalo', 'mándalo']) expect(d(yes)).toEqual({ kind: 'send' });
        for (const no of ['', 'no', 'no lo envíes', 'después', 'cancela']) expect(d(no)).toEqual({ kind: 'drop' });
        expect(d('no, dile que llego a las cinco')).toEqual({ kind: 'change', text: 'Llego a las cinco' });
        expect(d('sí, pero dile que en una hora')).toEqual({ kind: 'change', text: 'En una hora' });
        expect(d('termina el modo conducir')).toEqual({ kind: 'stop' });
    });

    it('never reaches the paid brain or the paid voice', () => {
        const source = fs.readFileSync(path.join(__dirname, '../src/utils/drivingMode.ts'), 'utf8');
        const flow = source.slice(source.indexOf('// Sending a message uses no AI'), source.indexOf(' * The audio brought to the phone while'));
        // Everything else (agenda, questions) goes to the assistant.
        expect(flow).toContain("if (wanted.kind === 'none') return askBrain(content);");
        expect(flow.length).toBeGreaterThan(2000);
        expect(flow).not.toMatch(/\b(?:brain|say|ask|prepare|vorianVoice|streamVoice|converse)\(/);
    });
});

describe('driving mode: a call asked for by voice, without AI', () => {
    const call = (said: string) => {
        const r: any = readCallRequest(said, all);
        return [r.kind, r.contact?.name ?? r.options?.map((o: any) => o.name).join('/') ?? '', r.video ?? null];
    };
    it.each([
        // What the owner really said on 2026-12-29.
        ['Llama a Alejandra por favor llamada de voz', 'to', 'alejandra', false],
        ['llama a Emi', 'to', 'Emi', false], ['¿Puedes llamar a Emi?', 'to', 'Emi', false],
        ['videollamada a Emi', 'to', 'Emi', true], ['haz una video llamada con Ana', 'to', 'Ana Pérez', true],
        ['quiero hacer una llamada de video a Emi', 'to', 'Emi', true], ['llama por video a Emi', 'to', 'Emi', true],
        ['llama a Emi por video', 'to', 'Emi', true], ['márcale a Emi', 'to', 'Emi', false],
        ['genera una llamada de voz para Alejandra', 'to', 'alejandra', false],
        ['llama a la Emi', 'to', 'Emi', false], ['llama a Emi y dile que ya voy', 'to', 'Emi', false],
        ['llama a Juan', 'which', 'Juan Soto/Juan Díaz', false], ['llama a Juan Díaz', 'to', 'Juan Díaz', false],
        ['llama a Rodrigo', 'who', '', false], ['haz una llamada', 'who', '', false], ['llamar', 'who', '', false],
        // Not a call to make now.
        ['llama a Emi mañana a las 5', 'none', '', null], ['recuérdame llamar a Emi', 'none', '', null],
        ['dile a Emi que me llame', 'none', '', null], ['la llamada con Emi a qué hora es', 'none', '', null],
        ['agenda una llamada con Emi', 'none', '', null], ['qué tengo hoy', 'none', '', null], ['me llamo Carlos', 'none', '', null],
    ])('"%s"', (said, kind, name, video) => expect(call(said)).toEqual([kind, name, video]));

    it('asks first when the name was only more or less that one', () => {
        expect((readCallRequest('llama a Emy', all) as any).sure).toBe(false);
        expect((readCallRequest('llama a Emi', all) as any).sure).toBe(true);
    });

    it('waits until the call is over, and does not wait for one that never opened', async () => {
        const clock = { later: (run: () => void, ms: number) => setTimeout(run, ms), cancel: (h: any) => clearTimeout(h) };
        const wanted: any = { conversationId: 'x', type: 'voice', handsFree: true };
        expect(await placeHandsFreeCall(wanted, clock)).toBe('not_opened');
        const off = setCallOpener(() => true);
        expect(await placeHandsFreeCall(wanted, clock, 20)).toBe('not_opened');
        const going = placeHandsFreeCall(wanted, clock, 20);
        const over = handsFreeCallOpened();
        expect(await placeHandsFreeCall(wanted, clock)).toBe('not_opened');
        await new Promise((resolve) => setTimeout(resolve, 40));
        over('no_answer');
        expect(await going).toBe('no_answer');
        off();
    });

    it('nobody talks over a call', () => {
        const source = fs.readFileSync(path.join(__dirname, '../src/utils/drivingMode.ts'), 'utf8');
        const drain = source.slice(source.indexOf('async function drain'));
        expect(drain.indexOf("if (isMicBusyBesides('driving')) return;")).toBeLessThan(drain.indexOf('busy = true;'));
    });
});
