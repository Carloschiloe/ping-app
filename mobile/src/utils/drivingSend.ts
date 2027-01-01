import { agrees, asWords, hasTimeCue, normalizeSpoken, refuses, type DrivingAnswer } from './drivingScript';

// Driving mode: sending a message the person starts, understood on the phone
// itself. No AI takes part, so it costs nothing: the words after the name are
// sent as they were said, once the person agrees.

export type Contact = { conversationId: string; name: string };

const POLITE = '(?:(?:por favor|porfa|oye|ya|mira|a ver|puedes|podr[ií]as|quiero|necesito|me puedes|le puedes|le podr[ií]as|quiero que|necesito que|quiero que le|necesito que le|le quiero|le necesito|me gustar[ií]a|quisiera|me ayudas a|ay[uú]dame a|vamos a|hay que|tienes que|te pido que|te pido que le)[\\s,]+)*';
const VERB = '(?:dile|decile|d[ií]gale|decirle|diles|digas|av[ií]sale|avisarle|avisa|cu[eé]ntale|contarle|escr[ií]bele|escribirle|escribe|escribir|m[aá]ndale|mandarle|manda|mandar|mandes|env[ií]ale|enviarle|env[ií]a|enviar|env[ií]es|env[ií]e|m[aá]ndame|env[ií]ame|(?:un\\s+)?mensaje|resp[oó]ndele|responderle|contéstale|contestale|preg[uú]ntale|preguntarle)';
const THING = '(?:(?:un|el|otro)?\\s*(?:mensaje|mensajito|texto|chat|recado)\\s+)?(?:por\\s+(?:vorian|el\\s+chat|aqu[ií]|ac[aá])\\s+)?';
const SEND = new RegExp(`^${POLITE}(${VERB})\\s+${THING}(al?|para)\\s+(.+)$`, 'i');
// The phone often misses the "a": "dile Alejandra que voy". Only with a name said exactly.
const SEND_NO_A = new RegExp(`^${POLITE}(${VERB})\\s+${THING}()(.+)$`, 'i');
const SEND_TO_NOBODY = new RegExp(`^${POLITE}(${VERB})(?:\\s+(?:un|el|otro))?(?:\\s+(?:mensaje|mensajito|texto))?[\\s.!?]*$`, 'i');

/** Joins the name and the message: "Ana que voy", "Ana diciendo que voy", "Ana: voy". */
const JOINT = /^[\s,.:;]*(?:(?:y\s+)?(?:diciendo(?:le)?|dici[eé]ndole|que\s+(?:le\s+)?dig[ao]|y?\s*dile|para\s+decirle|para\s+avisarle)[\s,:]+)?/i;
// "que me llame", "que no se preocupe" ask something of the other person: without the "que" they would say something else.
const ASKS_OF_THEM = /^que\s+(?:(?:no|por favor|me|te|se|nos|le|lo|la|los|las|ya)\s+)*(?:llame|espere|avise|mande|traiga|venga|pase|compre|vaya|responda|conteste|escriba|haga|diga|lleve|deje|cuide|salga|tenga|revise|pague|env[ií]e|confirme|preocupe|preocupen|apure|olvide|ponga|prepare|busque|vea|abra|cierre|ayude|preste|transfiera|deposite|sea|est[eé])(?![a-záéíóúñ])/i;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Between the name and the message: "a Ana un mensaje que diga que voy", "a Ana por favor".
const AFTER_NAME = /^[\s,.:;]*(?:(?:(?:un|otro)\s+(?:mensaje|mensajito|texto|recado)|por\s+favor|porfa(?:vor)?|por\s+(?:vorian|el\s+chat|aqu[ií]|ac[aá]))(?=[\s,.:;!?]|$)[\s,.:;!?]*)+/i;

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

const exact = (a: string, b: string) => a === b;
/** "Ale" for "Alejandra". Everyday short words are never a short name. */
const COMMON = /^(?:que|con|una|uno|los|las|del|por|para|mas|mis|sus|ese|esa|ella|ellos|este|esta|ahora|solo|san|mar|sol)$/;
const short = (a: string, b: string) => a.length >= 3 && b.startsWith(a) && !COMMON.test(a);
const WAYS = [exact, almost, short];

/** Who the words start with, and how many of them are the name. */
export function matchContact(words: string[], contacts: Contact[], ways = WAYS): { options: Contact[]; used: number } {
    const heard = words.map(normalizeSpoken);
    for (const same of ways) {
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
    let match = SEND.exec(plain);
    if (!match) {
        match = SEND_NO_A.exec(plain);
        if (!match || matchContact(match[3].trim().split(/\s+/), contacts, [exact]).used === 0) return { kind: 'none' };
    }
    // "pregúntale a Emi si viene" is not how it would be written: the person dictates it.
    const question = /^preg/i.test(match[1]);
    let words = match[3].trim().split(/\s+/);
    if (/^(?:mi|la|el|los|las|grupo)$/i.test(words[0]) && matchContact(words, contacts).used === 0) {
        while (words.length > 1 && /^(?:mi|la|el|los|las|grupo)$/i.test(words[0])) words = words.slice(1);
    }
    const { options, used } = matchContact(words, contacts);
    if (options.length === 0) {
        const at = words.findIndex((word, i) => i > 0 && /^(?:que|diciendo|diciéndole)$/i.test(word));
        return { kind: 'who', text: question || at < 0 ? '' : messageFrom(words.slice(at).join(' ')) };
    }
    const text = question ? '' : messageFrom(words.slice(used).join(' ').replace(AFTER_NAME, ''));
    return options.length === 1 ? { kind: 'to', contact: options[0], text } : { kind: 'which', options, text };
}

// "Llama a Ana", "márcale a Ana", "haz una videollamada con Ana", "llama por video a Ana".
const CALL_VERB = '(?:(?:video\\s?)?ll[aá]ma(?:le|la|lo|me|r|rle|rla|rlo)?|m[aá]rca(?:le|r|rle)?|telefonea(?:r|le)?|comun[ií]ca(?:me|rme))';
const CALL_NOUN = '(?:(?:haz(?:me|le)?|hacer(?:le|me)?|iniciar?|empieza|empezar|generar?|realizar?|abre|ponme)\\s+)?(?:una?\\s+)?(?:video\\s?)?llamad[ao]';
const CALL_HOW = '(?:[\\s,]+(?:de|por|con)\\s+(?:voz|v[ií]deo|c[aá]mara|vorian)|\\s+ahora|\\s+por\\s+favor)*';
const CALL = new RegExp(`^[¿¡\\s]*${POLITE}(?:${CALL_NOUN}|${CALL_VERB})${CALL_HOW}(?:\\s+(?:al?|con|para)\\s+(.+?))?[\\s.!?]*$`, 'i');
const ASKS_ABOUT = /\b(?:que|cuando|cual|donde|como|cuanto|cuantas|hora)\b/;
const ARTICLE = /^(?:mi|la|el|los|las|grupo)$/i;

export type CallRequest =
    | { kind: 'none' }
    | { kind: 'who'; video: boolean; named: boolean }
    | { kind: 'which'; video: boolean; options: Contact[] }
    | { kind: 'to'; video: boolean; contact: Contact; sure: boolean };

/** The name was said as it is written, not just something close to it. */
export function namedExactly(said: string, contact: Contact): boolean {
    const first = asWords(contact.name)[0];
    return Boolean(first) && asWords(said).includes(first);
}

/** A call to make now. "Llama a Ana mañana a las 5" is for the agenda, not a call. */
export function readCallRequest(said: string, contacts: Contact[]): CallRequest {
    const match = CALL.exec(said.trim());
    if (!match) return { kind: 'none' };
    const video = /v[ií]deo|c[aá]mara/i.test(said);
    if (!match[1]) return { kind: 'who', video, named: false };
    let words = match[1].trim().split(/\s+/);
    if (matchContact(words, contacts).used === 0) while (words.length > 1 && ARTICLE.test(words[0])) words = words.slice(1);
    const { options, used } = matchContact(words, contacts);
    const rest = words.slice(used).join(' ');
    if (hasTimeCue(rest) || (ASKS_ABOUT.test(normalizeSpoken(rest)) && !/^y\s/i.test(rest))) return { kind: 'none' };
    if (options.length === 0) return { kind: 'who', video, named: true };
    if (options.length > 1) return { kind: 'which', video, options };
    return { kind: 'to', video, contact: options[0], sure: namedExactly(words.slice(0, used).join(' '), options[0]) };
}

const CALL_ORDER = /^(?:(?:video)?llama(?:le|la|lo)?|marca(?:le)?|haz(?:le|me)?)$/;
const SEND_ORDER = /^(?:dile|avisale|cuentale|escribele|mandale|enviale|respondele|preguntale)$/;
// "ella me llama a Ana", "no llama a Ana": telling something, not asking for it.
const TELLING = /^(?:me|te|se|le|les|nos|lo|la|que|no|si|cuando|como|quien|el|ella|siempre|nunca|una|un)$/;

/**
 * "Llama a Ana" said without the name of Vorian (or with the name misheard):
 * only an order, to someone in the chats and named exactly. Messages count
 * only right after talking with Vorian. The person is always asked first.
 */
export function clearRequest(said: string, contacts: Contact[], justTalked: boolean): string | null {
    const words = said.trim().split(/\s+/).filter(Boolean);
    const plain = words.map(normalizeSpoken);
    for (let i = words.length - 1; i >= 0; i -= 1) {
        const calls = CALL_ORDER.test(plain[i]);
        if ((!calls && !(justTalked && SEND_ORDER.test(plain[i]))) || TELLING.test(plain[i - 1] ?? '')) continue;
        const order = words.slice(i).join(' ');
        if (calls) {
            const call = readCallRequest(order, contacts);
            if (call.kind === 'to' && call.sure && words.length - i <= 10) return order;
        } else {
            const send = readSendRequest(order, contacts);
            if (send.kind === 'to' && namedExactly(order, send.contact)) return order;
        }
    }
    return null;
}

/** "A Ana", "es Ana Pérez", "la primera": the person named after Vorian asked. */
export function readWho(said: string, contacts: Contact[]): Contact[] {
    const ordinal = /\b(primer[oa]?|segund[oa]|tercer[oa]?)\b/.exec(normalizeSpoken(said))?.[1];
    if (ordinal && contacts.length <= 3) {
        const pick = contacts[ordinal.startsWith('p') ? 0 : ordinal.startsWith('s') ? 1 : 2];
        if (pick) return [pick];
    }
    const words = said.trim().split(/\s+/).filter(Boolean);
    for (const way of WAYS) {
        for (let i = 0; i < words.length; i += 1) {
            const { options } = matchContact(words.slice(i), contacts, [way]);
            if (options.length > 0) return options;
        }
    }
    return [];
}

export type Decision = { kind: 'send' } | { kind: 'drop' } | { kind: 'stop' } | { kind: 'change' | 'add'; text: string };

/** What the person answered to "¿Lo envío?". Only agreeing sends; other words are read back first. */
export function readDecision(answer: DrivingAnswer): Decision {
    if (answer.kind === 'yes') return { kind: 'send' };
    if (answer.kind === 'stop_mode') return { kind: 'stop' };
    if (answer.kind === 'silence' || answer.kind === 'no' || answer.kind === 'later') return { kind: 'drop' };
    const said = answer.kind === 'yes_with_content' ? answer.content : answer.text;
    if (agrees(answer.kind === 'yes_with_content' ? `sí ${said}` : said)) return { kind: 'send' };
    if (refuses(said)) return { kind: 'drop' };
    const more = /^(?:(?:s[ií]|ya|bueno|ok|y|pero)[\s,.;:]+)*(?:agr[eé]gale|a[ñn][aá]dele|s[uú]male)(?:\s+tambi[eé]n)?[\s,:]+(.+)$/i.exec(said.trim());
    if (more) return { kind: 'add', text: messageFrom(more[1]) };
    const text = messageFrom(said
        .replace(/^(?:(?:no|s[ií]|ya|bueno|ok|mejor|pero|c[aá]mbialo|corr[ií]gelo)[\s,.;:]+)+/i, '')
        .replace(/^(?:y\s+)?(?:dile|ponle|pon|escribe|escr[ií]bele|m[aá]ndale|env[ií]ale|por)\s+/i, ''));
    return text ? { kind: 'change', text } : { kind: 'drop' };
}
