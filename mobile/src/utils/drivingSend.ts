import { asWords, normalizeSpoken, type DrivingAnswer } from './drivingScript';

// Driving mode: sending a message the person starts, understood on the phone
// itself. No AI takes part, so it costs nothing: the words after the name are
// sent as they were said, once the person agrees.

export type Contact = { conversationId: string; name: string };

const POLITE = '(?:(?:por favor|porfa|oye|ya|mira|a ver|puedes|podr[ií]as|quiero|necesito|me puedes|quiero que le|necesito que le)[\\s,]+)*';
const VERB = '(?:dile|decile|d[ií]gale|decirle|diles|digas|av[ií]sale|avisarle|avisa|cu[eé]ntale|contarle|escr[ií]bele|escribirle|escribe|escribir|m[aá]ndale|mandarle|manda|mandar|mandes|env[ií]ale|enviarle|env[ií]a|enviar|env[ií]es|resp[oó]ndele|responderle|contéstale|contestale|preg[uú]ntale|preguntarle)';
const THING = '(?:(?:un|el|otro)?\\s*(?:mensaje|mensajito|texto|chat)\\s+)?';
const SEND = new RegExp(`^${POLITE}(${VERB})\\s+${THING}(?:al?|para)\\s+(.+)$`, 'i');
const SEND_TO_NOBODY = new RegExp(`^${POLITE}(${VERB})(?:\\s+(?:un|el|otro))?(?:\\s+(?:mensaje|mensajito|texto))?[\\s.!?]*$`, 'i');

/** Joins the name and the message: "Ana que voy", "Ana diciendo que voy", "Ana: voy". */
const JOINT = /^[\s,.:;]*(?:(?:y\s+)?(?:diciendo(?:le)?|dici[eé]ndole|que\s+diga|y?\s*dile|para\s+decirle|para\s+avisarle)[\s,:]+)?/i;
// "que me llame", "que no se preocupe" ask something of the other person: without the "que" they would say something else.
const ASKS_OF_THEM = /^que\s+(?:(?:no|por favor|me|te|se|nos|le|lo|la|los|las|ya)\s+)*(?:llame|espere|avise|mande|traiga|venga|pase|compre|vaya|responda|conteste|escriba|haga|diga|lleve|deje|cuide|salga|tenga|revise|pague|env[ií]e|confirme|preocupe|preocupen|apure|olvide|ponga|prepare|busque|vea|abra|cierre|ayude|preste|transfiera|deposite|sea|est[eé])(?![a-záéíóúñ])/i;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The message as it will be sent, from the words after the name. */
export function messageFrom(words: string): string {
    let text = words.replace(JOINT, '').trim();
    if (/^que\s/i.test(text) && !ASKS_OF_THEM.test(text)) text = text.replace(/^que\s+/i, '');
    return capital(text.replace(/^[\s,.:;]+/, '').trim());
}

export type SendRequest =
    | { kind: 'none' }                                    // not a message to send
    | { kind: 'who'; text: string }                       // nobody named, or nobody known by that name
    | { kind: 'which'; options: Contact[]; text: string } // more than one with that name
    | { kind: 'to'; contact: Contact; text: string };

/** Off by one letter: "Emy" for "Emi". Only for names of three letters or more with the same start. */
function almost(a: string, b: string): boolean {
    if (a.length < 3 || b.length < 3 || a[0] !== b[0] || Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
    const restA = a.slice(i);
    const restB = b.slice(i);
    return restA.slice(1) === restB.slice(1) || restA.slice(1) === restB || restA === restB.slice(1);
}

/** Who the words start with, and how many of them are the name. */
export function matchContact(words: string[], contacts: Contact[]): { options: Contact[]; used: number } {
    const heard = words.map(normalizeSpoken);
    for (const same of [(a: string, b: string) => a === b, almost]) {
        let used = 0;
        let options: Contact[] = [];
        for (const contact of contacts) {
            const name = asWords(contact.name);
            let count = 0;
            while (count < name.length && count < heard.length && heard[count] && same(heard[count], name[count])) count += 1;
            if (count === 0 || count < used) continue;
            // "Los Pérez" is not called by saying only "los".
            if (count === 1 && name.length > 1 && name[0].length < 3) continue;
            if (count > used) { used = count; options = []; }
            options.push(contact);
        }
        if (options.length > 0) return { options, used };
    }
    return { options: [], used: 0 };
}

export function readSendRequest(said: string, contacts: Contact[]): SendRequest {
    const plain = said.trim();
    if (SEND_TO_NOBODY.test(plain)) return { kind: 'who', text: '' };
    const match = SEND.exec(plain);
    if (!match) return { kind: 'none' };
    // "pregúntale a Emi si viene" is not how it would be written: the person dictates it.
    const question = /^preg/i.test(match[1]);
    let words = match[2].trim().split(/\s+/);
    if (/^(?:mi|la|el|los|las|grupo)$/i.test(words[0]) && matchContact(words, contacts).used === 0) {
        while (words.length > 1 && /^(?:mi|la|el|los|las|grupo)$/i.test(words[0])) words = words.slice(1);
    }
    const { options, used } = matchContact(words, contacts);
    if (options.length === 0) {
        const at = words.findIndex((word, i) => i > 0 && /^(?:que|diciendo|diciéndole)$/i.test(word));
        return { kind: 'who', text: question || at < 0 ? '' : messageFrom(words.slice(at).join(' ')) };
    }
    const text = question ? '' : messageFrom(words.slice(used).join(' '));
    return options.length === 1 ? { kind: 'to', contact: options[0], text } : { kind: 'which', options, text };
}

/** "A Ana", "es Ana Pérez", "la primera": the person named after Vorian asked. */
export function readWho(said: string, contacts: Contact[]): Contact[] {
    const ordinal = /\b(primer[oa]?|segund[oa]|tercer[oa]?)\b/.exec(normalizeSpoken(said))?.[1];
    if (ordinal && contacts.length <= 3) {
        const pick = contacts[ordinal.startsWith('p') ? 0 : ordinal.startsWith('s') ? 1 : 2];
        if (pick) return [pick];
    }
    const words = said.trim().split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i += 1) {
        const { options } = matchContact(words.slice(i), contacts);
        if (options.length > 0) return options;
    }
    return [];
}

export type Decision = { kind: 'send' } | { kind: 'drop' } | { kind: 'stop' } | { kind: 'change'; text: string };

/** What the person answered to "¿Lo envío?". Only a plain yes sends. */
export function readDecision(answer: DrivingAnswer): Decision {
    if (answer.kind === 'yes') return { kind: 'send' };
    if (answer.kind === 'stop_mode') return { kind: 'stop' };
    if (answer.kind === 'silence' || answer.kind === 'no' || answer.kind === 'later') return { kind: 'drop' };
    const said = answer.kind === 'yes_with_content' ? answer.content : answer.text;
    if (/^(?:env[ií]a|m[aá]nda)(?:lo|la|selo|le|sela)?[\s.!]*$/i.test(said.trim())) return { kind: 'send' };
    const text = messageFrom(said
        .replace(/^(?:(?:no|mejor|pero|c[aá]mbialo|corr[ií]gelo)[\s,.;:]+)+/i, '')
        .replace(/^(?:y\s+)?(?:dile|ponle|pon|escribe|escr[ií]bele|por)\s+/i, ''));
    return text ? { kind: 'change', text } : { kind: 'drop' };
}
