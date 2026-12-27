// Finding what was typed inside a text the way the server does: accents,
// capitals and extra spaces do not matter («camion» marks «camión»).
export type TextPart = { text: string; hit: boolean };

/** Same length as the text, so a place in one is the same place in the other. */
export function foldSameLength(text: string): string {
    let folded = '';
    for (let i = 0; i < text.length; i += 1) {
        const plain = text[i].normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        folded += plain.length === 1 ? plain : text[i];
    }
    return folded;
}

function matcher(query: string): RegExp | null {
    const words = foldSameLength(query.normalize('NFC')).trim();
    if (!words) return null;
    return new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'g');
}

export function splitByMatch(text: string, query: string): TextPart[] {
    const find = matcher(query);
    if (!find) return [{ text, hit: false }];
    const parts: TextPart[] = [];
    let from = 0;
    for (const found of foldSameLength(text).matchAll(find)) {
        const at = found.index ?? 0;
        if (at > from) parts.push({ text: text.slice(from, at), hit: false });
        from = at + found[0].length;
        parts.push({ text: text.slice(at, from), hit: true });
    }
    if (from < text.length) parts.push({ text: text.slice(from), hit: false });
    return parts;
}

export const hasMatch = (text: string, query: string): boolean => splitByMatch(text, query).some((part) => part.hit);

/** The piece of a long message around what was found, on one line. */
export function snippetAround(text: string, query: string, before = 18): string {
    const line = text.replace(/\s+/g, ' ').trim();
    const at = foldSameLength(line).search(matcher(query) ?? /^/);
    if (at <= before + 6) return line;
    const cut = line.lastIndexOf(' ', at - before);
    return `…${line.slice(cut > 0 ? cut + 1 : at - before)}`;
}

/** «3 de 12», or what is going on instead. */
export function searchStatus(input: { query: string; loading: boolean; failed: boolean; total: number; more: boolean; index: number }): string {
    if (input.query.trim().length < 2) return 'Escribe una palabra';
    if (input.failed) return 'No se pudo buscar';
    if (input.loading) return 'Buscando…';
    if (input.total === 0) return 'Sin resultados';
    return `${input.index + 1} de ${input.total}${input.more ? '+' : ''}`;
}
