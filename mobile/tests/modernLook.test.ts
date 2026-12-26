import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');

describe('a cleaner, more current look', () => {
    it('one tick is sent, two is delivered, two lit up is read', () => {
        const mark = read('components/chat/DeliveryTicks.tsx');
        expect(mark).not.toContain('<Circle ');
        const [sent, arrived] = mark.split("state === 'sent' ? (")[1].split(') : (');
        expect(sent.match(/<Path /g)).toHaveLength(1);
        expect(arrived.match(/<Path /g)).toHaveLength(2);
        expect(mark).toContain('read ? colors.readTick');
        expect(mark).toContain('read ? colors.listTickRead : colors.listTick');
        for (const word of ['Leído', 'Entregado', 'Enviado']) expect(mark).toContain(word);
        for (const file of ['components/CommitmentsStrip.tsx', 'components/GroupTaskCard.tsx', 'screens/SettingsScreen.tsx', 'screens/TaskHistoryScreen.tsx']) {
            expect(read(file), file).not.toContain('checkmark-done');
        }
    });

    it('the time shares the last line of a plain text, and only there', () => {
        const item = read('components/MessageItem.tsx');
        expect(item).toContain('timeInline && !looseEmoji && styles.metaLastLine');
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

describe('the same person looks the same everywhere', () => {
    it('the color of a photo-less person comes from the name on every screen', () => {
        expect(read('components/ConversationRow.tsx')).toContain('avatarGradient(displayName)');
        expect(read('components/ChatHeader.tsx')).toContain('avatarGradient(chatTitle');
        expect(read('screens/ChatInfoScreen.tsx')).toContain('avatarGradient(name)');
        expect(read('components/MessageItem.tsx')).toContain('avatarColor(fullName || ');
    });
});

describe('what only shows on a real phone', () => {
    it('the date and its message share one view, so the inverted list keeps the date on top', () => {
        const chat = read('screens/ChatScreen.tsx');
        const row = chat.slice(chat.indexOf('const renderMessage'), chat.indexOf('formatTime={formatTime}'));
        expect(row).toMatch(/return \(\s*<View>\s*\{showDate/);
    });
    it('the bar and the message box leave air above the buttons of the phone', () => {
        expect(read('design/FloatingTabBar.tsx')).toContain('Math.max(inset + 8, 12)');
        expect(read('components/ChatInput.tsx')).toMatch(/insets\.bottom \+ \(Platform\.OS === 'ios' \? 0 : 8\)/);
    });
});

describe('windows that rise from the bottom, on a real phone', () => {
    it('slide with their own window, so none is left floating above the bottom', () => {
        for (const file of ['components/NewConversationSheet.tsx', 'screens/AgentPreviewScreen.tsx']) {
            expect(read(file)).not.toContain('SlideInDown');
        }
    });
    it('the detail of a commitment is as tall as its content, so the date is never cut', () => {
        const detail = read('components/compromisos/CommitmentDetailSheet.tsx');
        expect(detail).toContain('scroll: { flexGrow: 0, flexShrink: 1 }');
        expect(detail).not.toContain('<ScrollView style={{ flex: 1 }}');
    });
});
