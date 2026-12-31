
export type CanonicalReadTarget =
    | { kind: 'person'; id: string; personKind: 'user' | 'contact' }
    | { kind: 'commitment'; id: string }
    | { kind: 'proposal'; id: string }
    | { kind: 'conversation'; id: string; lineage: { conversationId: string } };

