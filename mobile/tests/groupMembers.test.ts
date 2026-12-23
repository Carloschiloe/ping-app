import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isGroupNotice } from '../src/utils/messageCompat';
import { needsDeliveryReceipt, needsReadReceipt } from '../src/utils/messageReceipts';

const read = (path: string) => readFileSync(join(__dirname, '../src', path), 'utf8');

describe('who left the group, in the chat', () => {
    const line = { id: 'm', sender_id: 'beto', content: 'Beto salió del grupo', metadata: { isSystem: true, groupNotice: true } };

    it('is a line of the chat; the old task notices still are not', () => {
        expect(isGroupNotice(line)).toBe(true);
        expect(isGroupNotice({ ...line, metadata: undefined, meta: line.metadata })).toBe(true);
        expect(isGroupNotice({ ...line, metadata: { isSystem: true } })).toBe(false);
        expect(isGroupNotice({ content: 'Beto salió del grupo' })).toBe(false);
    });

    it('is not a message to be read', () => {
        expect(needsReadReceipt(line, 'yo')).toBe(false);
        expect(needsDeliveryReceipt(line, 'yo')).toBe(false);
    });
});

describe('the group screen', () => {
    const screen = read('screens/ChatInfoScreen.tsx');

    it('anybody in it can leave; only an admin deletes it for everybody', () => {
        expect(screen).toMatch(/\{!!currentMembership && \([\s\S]*Salir del grupo[\s\S]*\{isAdmin && \([\s\S]*Eliminar grupo para todos/);
    });

    it('asks before leaving and before taking somebody out', () => {
        for (const action of ['const removeMember', 'const leaveGroup']) {
            const body = screen.slice(screen.indexOf(action), screen.indexOf('removeParticipant(', screen.indexOf(action)));
            expect(body).toContain('await confirmAction(');
            expect(body).toContain('if (!ok) return;');
        }
    });

    it('only an admin gets the options of somebody else', () => {
        expect(read('components/chat-info/GroupMembersSection.tsx')).toContain('{isAdmin && member.id !== currentUserId && (');
    });
});
