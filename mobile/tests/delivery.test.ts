import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { deliveryStateOf, deliveryWords } from '../src/utils/deliveryState';
import { fileLine } from '../src/utils/fileLine';
import { isLooseEmoji } from '../src/utils/looseEmoji';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');

describe('how far a message got', () => {
    it('sent, delivered and read are three different things', () => {
        expect(deliveryStateOf({ status: 'sent' })).toBe('sent');
        expect(deliveryStateOf({ status: 'delivered' })).toBe('delivered');
        expect(deliveryStateOf({ status: 'read' })).toBe('read');
        expect(deliveryStateOf(undefined)).toBe('sent');
    });
    it('in «Para mí» nobody else has to receive it', () => {
        expect(deliveryStateOf({ status: 'sent', receipt_summary: { not_applicable: true } })).toBe('read');
        expect(deliveryWords({ status: 'sent', receipt_summary: { not_applicable: true } })).toBeNull();
    });
    it('says it in words under the last message, and counts readers in a group', () => {
        expect(deliveryWords({ status: 'sent' })).toBe('Enviado');
        expect(deliveryWords({ status: 'delivered' })).toBe('Entregado');
        expect(deliveryWords({ status: 'read' })).toBe('Leído');
        expect(deliveryWords({ status: 'delivered', receipt_summary: { recipient_count: 4, read_count: 2 } }, true)).toBe('Leído por 2 de 4');
        expect(deliveryWords({ status: 'read', receipt_summary: { recipient_count: 4, read_count: 4 } }, true)).toBe('Leído por todos');
    });
    it('a message still waiting to go out says nothing yet', () => {
        for (const status of ['pending_offline', 'rejected_offline', 'result_unknown', 'sending']) expect(deliveryWords({ status })).toBeNull();
    });
    it('the bubble and the list of chats read it from the same place, and a new reader repaints it', () => {
        expect(read('components/MessageItem.tsx')).toContain('state={deliveryStateOf(item)}');
        expect(read('components/ConversationRow.tsx')).toContain('state={deliveryStateOf(lastMsg)}');
        expect(read('components/MessageItem.tsx')).toContain('prev.item.receipt_summary?.read_count === next.item.receipt_summary?.read_count');
        expect(read('components/MessageItem.tsx')).toContain('prev.isNewest === next.isNewest');
    });
});

describe('what goes inside a message', () => {
    it('one to three emojis alone go big', () => {
        for (const text of ['👏👏', '❤️', '👍🏽', '👨‍👩‍👧', '🇨🇱', '😂 😂 😂']) expect(isLooseEmoji(text), text).toBe(true);
        for (const text of ['', 'ok 👍', '👏👏👏👏', '12', '?', '#']) expect(isLooseEmoji(text), text).toBe(false);
    });
    it('a file says what it is and how much it weighs', () => {
        expect(fileLine('informe.pdf', 1_900_000)).toBe('PDF · 1,9 MB');
        expect(fileLine('costos.xlsx', 50_000)).toBe('XLSX · 50 KB');
        expect(fileLine('sin nombre', null)).toBe('Documento');
    });
});
