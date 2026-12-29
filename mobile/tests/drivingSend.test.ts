import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readAnswer } from '../src/utils/drivingScript';
import { readDecision, readSendRequest, readWho } from '../src/utils/drivingSend';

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
