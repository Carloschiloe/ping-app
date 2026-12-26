// Written as ranges: the phone's engine does not know every \p{…} name.
const PICTURE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B55}\u{2764}]/gu;
const ATTACHED = /[\u{FE0F}\u{1F3FB}-\u{1F3FF}]/gu;
const JOINED = /\u{200D}[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
const FLAG = /[\u{1F1E6}-\u{1F1FF}]{2}/gu;

/** One to three emojis and nothing else. */
export function isLooseEmoji(text: string): boolean {
    if (!text || text.length > 40) return false;
    const plain = text.replace(ATTACHED, '').replace(JOINED, '').replace(FLAG, '\u{1F3F3}').replace(/\s/g, '');
    const pictures = plain.match(PICTURE)?.length ?? 0;
    return pictures >= 1 && pictures <= 3 && plain.replace(PICTURE, '') === '';
}
