const NEVER = new Set(['Call', 'IncomingCall', 'Driving']);
const WRITING = new Set(['Chat', 'PingAI', 'NewGroup', 'Auth', 'CompleteProfile', 'PasswordRecovery']);

/** Where «Hay una actualización» goes now: a card in front, a small reminder, or nowhere yet. */
export function updateNoticeFor(now: { ready: boolean; locked: boolean; micBusy: boolean; route?: string; postponed: boolean }): 'card' | 'reminder' | null {
    if (!now.ready || now.locked || now.micBusy || !now.route || NEVER.has(now.route)) return null;
    return now.postponed || WRITING.has(now.route) ? 'reminder' : 'card';
}

/** The line in Ajustes. */
export function updateLine(state: 'off' | 'looking' | 'current' | 'ready' | 'failed', since: Date | null): string {
    if (state === 'ready') return 'Hay una lista. Toca para actualizar';
    if (state === 'looking') return 'Buscando…';
    if (state === 'failed') return 'No se pudo revisar. Toca para intentar de nuevo';
    if (state === 'off' || !since) return 'Tienes la última versión';
    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
    const time = `${String(since.getHours()).padStart(2, '0')}:${String(since.getMinutes()).padStart(2, '0')}`;
    return `Tienes la última versión, del ${since.getDate()} ${months[since.getMonth()]} a las ${time}`;
}
