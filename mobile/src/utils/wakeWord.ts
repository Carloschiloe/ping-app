import AsyncStorage from '@react-native-async-storage/async-storage';

// "Hola Vorian": with the app open, saying it opens the live voice.
// Speech recognisers often hear the name as a similar word, so close
// spellings count too, but only right after a greeting or on its own.

const KEY = 'vorian.wake_word';
// "borean": dictated on the owner's phone (2026-12-29). "luna": a phone heard "Hola Vorian" as "Hola Luna" (2026-11-14).
const NAME = '(?:vorian|borian|vorean|borean|florian|forian|dorian|morian|gorian|lorian|torian|orian|bo?rian|vorin|boriam|boria|luna)';
// The name said on its own counts too, but "luna" alone is just a word.
const WAKE_PATTERN = new RegExp(`(?:^|\\b)(?:hola|ola|oye|oe|hey|ey|ok|okey)\\s*${NAME}\\b|^(?!luna$)${NAME}$`);

/** Words the phone's listener is told to expect, so it favours the name. */
export const WAKE_HINTS = ['Vorian', 'Hola Vorian', 'Oye Vorian', 'Hey Vorian'];

export function normalizeHeard(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function isWakePhrase(text: unknown): boolean {
    if (typeof text !== 'string') return false;
    return WAKE_PATTERN.test(normalizeHeard(text));
}

const GREET = '(?:hola|ola|oye|oie|oiga|oe|hey|ey|hei|ei|jey|ok|okey|okay|alo|buenas|escucha|escuchame|hello)';
const GREETING = new RegExp(`^${GREET}$`);
const NAME_ONLY = new RegExp(`^${NAME}$`);
const GREETING_AND_NAME = new RegExp(`^${GREET}${NAME}$`);
// The name without a greeting: only spellings that are not also other people's names.
const CLEAR_NAME = /^(?:vorian|borian|vorean|borean|vorin|boriam)$/;
// "le dije a Vorian", "la app de Vorian": talking about it, not to it.
const TALKING_ABOUT = /^(?:a|al|de|del|con|para|por|en|el|la|un|una|que|como|se|es|llama|llamado|sin|sobre|uso|usa|usar|usas|tengo|instala|instalar)$/;

/**
 * What was said after calling Vorian, in any of the usual ways: "Hola Vorian,
 * dile a Ana que voy", "Oye Vorian…", "Hey Vorian…" or just "Vorian…" give
 * "dile a Ana que voy"; the name alone gives ''. Null when nobody called.
 */
export function afterWake(text: string): string | null {
    const words = text.trim().split(/\s+/).filter(Boolean);
    const plain = words.map(normalizeHeard);
    let from = -1;
    for (let i = 0; i < words.length && from < 0; i += 1) {
        if (GREETING_AND_NAME.test(plain[i])) from = i + 1;
        else if (GREETING.test(plain[i]) && NAME_ONLY.test(plain[i + 1] ?? '')) from = i + 2;
        else if (CLEAR_NAME.test(plain[i]) && !TALKING_ABOUT.test(plain[i - 1] ?? '')) from = i + 1;
    }
    if (from < 0) return isWakePhrase(text) ? '' : null;
    const rest = words.slice(from).join(' ').replace(/^[\s,.;:!¡?-]+/, '').trim();
    // Called twice because nobody answered: "Hola Vorian, hola Vorian, dile…".
    return afterWake(rest) ?? rest;
}

export async function loadWakeWord(): Promise<boolean> {
    try { return (await AsyncStorage.getItem(KEY)) === 'true'; } catch { return false; }
}

export async function saveWakeWord(value: boolean): Promise<void> {
    try { await AsyncStorage.setItem(KEY, value ? 'true' : 'false'); } catch { /* stays as it was */ }
    wakeWordListeners.forEach((listener) => listener(value));
}

const wakeWordListeners = new Set<(on: boolean) => void>();
export function onWakeWordChange(listener: (on: boolean) => void): () => void {
    wakeWordListeners.add(listener);
    return () => { wakeWordListeners.delete(listener); };
}
