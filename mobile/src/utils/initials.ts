// One rule for the letters of an avatar without a photo, so the same person
// shows the same letters in the list, the chat header, the bubbles and the info.
export function initialsOf(name?: string | null, fallback?: string | null): string {
    const words = (name || '').trim().split(/\s+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    const only = words[0] || (fallback || '').trim();
    return only ? only.substring(0, 2).toUpperCase() : '?';
}

// A group takes its first two words: «Proyecto Puerto Montt» is «PP».
export function groupInitialsOf(name?: string | null): string {
    const words = (name || '').trim().split(/\s+/).filter(Boolean);
    return words.length >= 2 ? (words[0][0] + words[1][0]).toUpperCase() : initialsOf(name);
}
