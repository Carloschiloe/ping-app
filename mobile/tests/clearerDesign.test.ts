import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { conversationDate } from '../src/utils/conversationDate';

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');

describe('when a chat last moved', () => {
    const now = new Date(2026, 11, 23, 9, 30); // Wednesday
    const at = (y: number, m: number, d: number, h = 18) => conversationDate(new Date(y, m, d, h, 5).toISOString(), now);

    it('says it the way people do', () => {
        expect(at(2026, 11, 23, 8)).toBe('08:05');
        expect(at(2026, 11, 22, 23)).toBe('Ayer');
        expect(at(2026, 11, 21)).toBe('Lunes');
        expect(at(2026, 11, 17)).toBe('Jueves');
    });

    it('never names a weekday that could be today, and adds the year when it changes', () => {
        expect(at(2026, 11, 16)).toBe('16 dic');
        expect(at(2025, 11, 30)).toBe('30/12/25');
    });

    it('stays empty for a broken date', () => {
        expect(conversationDate('nada', now)).toBe('');
    });
});

describe('calm places to read', () => {
    it('lists and chats sit on the soft waves; voice keeps the bright ones', () => {
        expect(read('navigation/index.tsx')).toMatch(/<GlassBackdrop calm>\s*<Tab\.Navigator/);
        expect(read('screens/ChatScreen.tsx')).toContain('<GlassBackdrop calm>');
        expect(read('components/agent/LiveVoiceSession.tsx')).toContain('<GlassBackdrop night>');
    });

    it('nothing shows through the tab bar', () => {
        const bar = read('design/FloatingTabBar.tsx');
        expect(bar).toContain('tint={colors.tabBar}');
        expect(bar).toContain('colors={gradients.tabFade}');
    });

    it('a chat of two repeats no photo, and a deleted message has no bubble', () => {
        const item = read('components/MessageItem.tsx');
        expect(item).toContain('{!isMe && isGroup && (\n                    <TouchableOpacity\n                        style={styles.senderAvatarContainer}');
        expect(item).toContain('isTombstoned ? styles.bubbleGone');
    });
});
