import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', 'src', rel), 'utf-8').replace(/\r\n/g, '\n');

// Every tappable part of a bubble takes the touch from it. Any of them that
// forgets the hold leaves that spot without react, reply, forward and copy.
describe('Holding any part of a message opens its menu', () => {
    const item = read('components/MessageItem.tsx');
    const bubble = item.slice(item.indexOf('onLongPress={openMenu}') - 400);

    it('every tappable part inside the bubble passes the hold on', () => {
        const tags = [...bubble.matchAll(/<TouchableOpacity\b[\s\S]*?\n?\s*>\n/g)].map((m) => m[0]);
        const deaf = tags.filter((tag) => !tag.includes('onLongPress={openMenu}') && !tag.includes('suggestionChip'));
        expect(tags.length).toBeGreaterThanOrEqual(5);
        expect(deaf).toEqual([]);
    });

    it('audio, links and commitment cards hand it to the message', () => {
        expect(item).toMatch(/<AudioPlayer [^\n]*onLongPress=\{openMenu\}/);
        expect(read('components/AudioPlayer.tsx')).toContain('onPress={toggle} onLongPress={onLongPress}');
        expect(item).toMatch(/Linking\.openURL\(part\)\}\n\s*onLongPress=\{onLongPress\}/);
        expect(item).toMatch(/<InlineLinkText[\s\S]*?onLongPress=\{openMenu\}\n\s*\/>/);
        expect(item).toMatch(/<GroupTaskCard[\s\S]*?onLongPress=\{openMenu\}\n\s*\/>/);
        expect(read('components/GroupTaskCard.tsx')).toMatch(/setShowDetails\(true\)\}\n\s*onLongPress=\{onLongPress\}/);
    });

    it('the menu keeps every action', () => {
        const menu = read('components/MessageActionsModal.tsx');
        for (const label of ['Responder', 'Reenviar', 'Copiar', 'Seleccionar', 'Eliminar', 'Denunciar']) expect(menu).toContain(label);
        expect(read('screens/ChatScreen.tsx')).toContain('setSelectedMsg(msg);');
    });

    it('leaving the forward list never leaves the chat picking messages', () => {
        const chat = read('screens/ChatScreen.tsx');
        expect(chat).toContain('if (forwardingFromMenu.current) setMultiSelect([]);');
        expect(chat).toContain('{isMultiSelecting ? (\n                <SelectionBar');
        const bar = read('components/chat/SelectionBar.tsx');
        expect(bar).toContain("addEventListener('hardwareBackPress', () => { onCancel(); return true; })");
        // White on the light look's pale bar hid the way out.
        expect(bar).not.toContain('onAccent');
    });
});
