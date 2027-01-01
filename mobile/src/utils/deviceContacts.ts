export type DeviceContact = {
    id: string;
    name: string;
    phone?: string;
    /** Every number saved for this person: any of them may be the one in Vorian. */
    phones?: string[];
    email?: string;
    /** The chat already open with this person. */
    conversationId?: string;
    registered?: {
        id: string;
        full_name?: string | null;
        avatar_url?: string | null;
        phone?: string | null;
        email?: string | null;
        contactProof?: string;
    };
};

type Registered = NonNullable<DeviceContact['registered']>;

type ContactDetails = {
    id: string;
    fullName?: string | null;
    phones?: { number?: string | null }[];
    emails?: { address?: string | null; email?: string | null }[];
};

export function normalizePhone(raw: string): string | null {
    const digits = raw.replace(/\D/g, '');
    // Chilean mobiles saved before they had nine digits: the 9 in front is missing.
    const old = digits.match(/^(?:56)?([89]\d{7})$/);
    if (old && (digits.length === 10 || !raw.trim().startsWith('+'))) return `+569${old[1]}`;
    if (raw.trim().startsWith('+')) {
        const value = `+${digits}`;
        return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
    }
    if (digits.startsWith('56') && digits.length === 11) return `+${digits}`;
    if (digits.length === 9) return `+56${digits}`;
    return null;
}

export function mapDeviceContacts(details: ContactDetails[]): DeviceContact[] {
    const contacts: DeviceContact[] = [];
    for (const contact of details) {
        const phones = Array.from(new Set((contact.phones || [])
            .map((entry) => entry.number ? normalizePhone(entry.number) : null)
            .filter((value): value is string => !!value)));
        const phone = phones[0];
        const email = (contact.emails || [])
            .map((entry) => (entry.address || entry.email)?.trim().toLowerCase())
            .find((value): value is string => !!value && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
        if (!phone && !email) continue;
        contacts.push({
            id: contact.id,
            name: contact.fullName?.trim() || phone || email || 'Contacto',
            phone,
            ...(phones.length > 1 ? { phones } : {}),
            email,
        });
    }
    return contacts;
}

const phonesOf = (contact: DeviceContact) => contact.phones ?? (contact.phone ? [contact.phone] : []);

/** What is asked to the server, never more numbers or emails at once than it takes. */
export function contactQuestions(contacts: DeviceContact[], size = 400): { phones: string[]; emails: string[] }[] {
    const phones = Array.from(new Set(contacts.flatMap(phonesOf)));
    const emails = Array.from(new Set(contacts.flatMap((contact) => (contact.email ? [contact.email] : []))));
    const questions = [];
    for (let at = 0; at < Math.max(phones.length, emails.length); at += size) {
        questions.push({ phones: phones.slice(at, at + size), emails: emails.slice(at, at + size) });
    }
    return questions;
}

export function markRegistered(contacts: DeviceContact[], users: Registered[]): DeviceContact[] {
    const byPhone = new Map(users.flatMap((user) => (user.phone ? [[user.phone, user] as const] : [])));
    const byEmail = new Map(users.flatMap((user) => (user.email ? [[user.email.toLowerCase(), user] as const] : [])));
    return contacts.map((contact) => ({
        ...contact,
        registered: phonesOf(contact).map((phone) => byPhone.get(phone)).find(Boolean)
            ?? (contact.email ? byEmail.get(contact.email) : undefined),
    }));
}

/**
 * Who is in Vorian goes first. The people one already chats with are always
 * there, even if their account has no number to compare with the address book.
 */
export function withKnownPeople(contacts: DeviceContact[], conversations: any[] | undefined): DeviceContact[] {
    const chats = new Map<string, { conversationId: string; person: any }>();
    for (const chat of conversations ?? []) {
        const person = chat?.otherUser;
        if (!chat?.id || chat.isGroup || chat.isSelf || !person?.id || chats.has(person.id)) continue;
        chats.set(person.id, { conversationId: chat.id, person });
    }
    const inVorian = contacts
        .filter((contact) => contact.registered)
        .map((contact) => ({ ...contact, conversationId: chats.get(contact.registered!.id)?.conversationId }));
    const found = new Set(inVorian.map((contact) => contact.registered!.id));
    const known = Array.from(chats.values())
        .filter(({ person }) => !found.has(person.id))
        .map(({ conversationId, person }): DeviceContact => ({
            id: `chat:${person.id}`,
            name: person.full_name || person.email?.split('@')[0] || 'Usuario',
            conversationId,
            registered: person,
        }));
    return [...known, ...inVorian, ...contacts.filter((contact) => !contact.registered)];
}
