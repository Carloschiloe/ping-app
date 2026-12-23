import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');

describe('a cleaner, more current look', () => {
    it('one round mark says sent, delivered or read, never a double tick', () => {
        const mark = read('components/chat/DeliveryTicks.tsx');
        expect(mark.match(/<Circle /g)).toHaveLength(1);
        expect(mark.match(/<Path /g)).toHaveLength(1);
        for (const word of ['Leído', 'Entregado', 'Enviado']) expect(mark).toContain(word);
        for (const file of ['components/CommitmentsStrip.tsx', 'components/GroupTaskCard.tsx', 'screens/SettingsScreen.tsx', 'screens/TaskHistoryScreen.tsx']) {
            expect(read(file), file).not.toContain('checkmark-done');
        }
    });

    it('the time shares the last line of a plain text, and only there', () => {
        const item = read('components/MessageItem.tsx');
        expect(item).toContain('timeInline && styles.metaLastLine');
        for (const kind of ['isTombstoned', 'isImage', 'isVideo', 'isAudio', 'isDocument', 'isLocationShare', 'hasPrivateAttachment']) {
            expect(item.match(/const timeInline = [^;]*;/)![0], kind).toContain(`!${kind}`);
        }
    });

    it('a new neighbour redraws the message, so blocks never keep an old shape', () => {
        const item = read('components/MessageItem.tsx');
        expect(item).toContain('prev.joinsAbove === next.joinsAbove');
        expect(item).toContain('prev.joinsBelow === next.joinsBelow');
    });
});
