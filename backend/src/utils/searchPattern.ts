// What a person types against what was written: «camion» finds «camión» and the
// other way round. Postgres does it with a case-insensitive regular expression
// (imatch), so no index or migration is needed; everything typed is literal.
const ALIKE: Record<string, string> = {
    a: 'aáàäâã', e: 'eéèëê', i: 'iíìïî', o: 'oóòöôõ', u: 'uúùüû', n: 'nñ', c: 'cç',
};

/** Lower case and without accents. */
export const foldText = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function searchPattern(term: string): string {
    return Array.from(term.normalize('NFC').trim().replace(/\s+/g, ' '))
        .map((char) => {
            if (char === ' ') return '\\s+';
            const alike = ALIKE[foldText(char)];
            if (alike) return `[${alike}${alike.toUpperCase()}]`;
            return /[\p{L}\p{N}]/u.test(char) || char.codePointAt(0)! > 127 ? char : `\\${char}`;
        })
        .join('');
}

/** One `or` over several columns; quoted, so commas and brackets stay literal. */
export function anyColumnMatches(columns: string[], pattern: string): string {
    const quoted = `"${pattern.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
    return columns.map((column) => `${column}.imatch.${quoted}`).join(',');
}

/** The text people read: old attachments keep their address inside the content. */
export function readableContent(content: string | null | undefined): string {
    const text = content ?? '';
    if (/^\[(audio|imagen|video)\]/i.test(text)) return '';
    return text.match(/^\[document=([^\]]+)\]/i)?.[1] ?? text.replace(/^\[location\]\s*/i, '');
}

export const contentMatches = (content: string | null | undefined, term: string): boolean =>
    foldText(readableContent(content)).replace(/\s+/g, ' ').includes(foldText(term).trim().replace(/\s+/g, ' '));

export const NOT_SYSTEM = 'metadata->>isSystem.is.null,metadata->>isSystem.neq.true';
