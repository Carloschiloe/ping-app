import { conversationDate } from './conversationDate';
import { messagePreview } from './messagePreview';
import { snippetAround } from './searchText';

export type SearchFilter = 'all' | 'messages' | 'people' | 'commitments';
export type SearchRow = {
    id: string;
    kind: 'message' | 'person' | 'group' | 'commitment';
    name: string;
    line: string;
    date: string;
    avatarUrl?: string | null;
    /** Whose initials, when they are not the ones of the name. */
    pictureName?: string;
    isGroup?: boolean;
    isSelf?: boolean;
    item: any;
};
export type SearchSection = { key: Exclude<SearchFilter, 'all'>; title: string; rows: SearchRow[] };

export const SEARCH_FILTERS: { key: SearchFilter; label: string }[] = [
    { key: 'all', label: 'Todo' },
    { key: 'messages', label: 'Mensajes' },
    { key: 'people', label: 'Personas' },
    { key: 'commitments', label: 'Compromisos' },
];

const personName = (person: any): string => person?.full_name || person?.email?.split('@')[0] || '';

function chatOf(conversation: any): Pick<SearchRow, 'name' | 'avatarUrl' | 'isGroup' | 'isSelf'> {
    if (conversation?.isSelf) return { name: 'Para mí', isSelf: true };
    if (conversation?.isGroup) {
        return { name: conversation.groupMetadata?.name || 'Grupo', avatarUrl: conversation.groupMetadata?.avatar_url, isGroup: true };
    }
    return { name: personName(conversation?.otherUser) || 'Chat', avatarUrl: conversation?.otherUser?.avatar_url };
}

/** What the server found, ready to read: every message says which chat it is in. */
export function searchSections(found: any, query: string, conversations: any[], userId?: string, filter: SearchFilter = 'all'): SearchSection[] {
    if (!found) return [];
    const chats = new Map(conversations.map((conversation) => [conversation.id, conversation]));
    const people: SearchRow[] = [
        ...(found.conversations || []).map((group: any): SearchRow => ({
            id: group.id, kind: 'group', name: group.name || 'Grupo', line: 'Grupo', date: '', avatarUrl: group.avatar_url, isGroup: true, item: group,
        })),
        ...(found.profiles || []).map((person: any): SearchRow => ({
            id: person.id, kind: 'person', name: personName(person), line: person.email || '', date: '', avatarUrl: person.avatar_url, item: person,
        })),
    ];
    const messages = (found.messages || []).map((message: any): SearchRow => {
        const chat = chatOf(chats.get(message.conversation_id));
        const text = snippetAround(messagePreview(message), query);
        const who = message.sender_id === userId ? 'Tú: ' : chat.isGroup && message.sender ? `${personName(message.sender).split(' ')[0]}: ` : '';
        return { id: message.id, kind: 'message', ...chat, line: chat.isSelf ? text : who + text, date: conversationDate(message.created_at), item: message };
    });
    const commitments = (found.commitments || []).map((commitment: any): SearchRow => ({
        id: commitment.id, kind: 'commitment', name: commitment.title || 'Compromiso',
        line: commitment.due_at ? `Para ${conversationDay(commitment.due_at)}` : 'Sin fecha', date: '', item: commitment,
    }));
    return ([
        { key: 'people', title: 'Personas y grupos', rows: people },
        { key: 'messages', title: 'Mensajes', rows: messages },
        { key: 'commitments', title: 'Compromisos', rows: commitments },
    ] as SearchSection[]).filter((section) => section.rows.length > 0 && (filter === 'all' || filter === section.key));
}

function conversationDay(iso: string): string {
    const date = new Date(iso);
    const day = date.toLocaleDateString('es-CL', { weekday: 'short', day: 'numeric', month: 'short' });
    return `el ${day.replace(/[.,]/g, '')}`;
}
