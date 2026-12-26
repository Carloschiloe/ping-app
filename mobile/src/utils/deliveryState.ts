export type DeliveryState = 'sent' | 'delivered' | 'read';

/** How far a message of mine got. A chat with nobody else in it is already read: by me. */
export function deliveryStateOf(message: any): DeliveryState {
    if (message?.receipt_summary?.not_applicable) return 'read';
    if (message?.status === 'read') return 'read';
    return message?.status === 'delivered' || message?.status === 'received' ? 'delivered' : 'sent';
}

const WORD: Record<DeliveryState, string> = { sent: 'Enviado', delivered: 'Entregado', read: 'Leído' };

/** The words under my last message; in a group, how many people already read it. */
export function deliveryWords(message: any, isGroup = false): string | null {
    const summary = message?.receipt_summary;
    if (!message || summary?.not_applicable || !['sent', 'delivered', 'received', 'read'].includes(message.status)) return null;
    const state = deliveryStateOf(message);
    const people = Number(summary?.recipient_count) || 0;
    const readers = Number(summary?.read_count) || 0;
    if (isGroup && people > 1 && state !== 'read' && readers > 0) return `Leído por ${readers} de ${people}`;
    return isGroup && people > 1 && state === 'read' ? 'Leído por todos' : WORD[state];
}
