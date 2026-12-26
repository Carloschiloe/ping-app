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
    it('every screen sits on the same deep light; voice is always the dark one', () => {
        expect(read('navigation/index.tsx')).toMatch(/<GlassBackdrop>\s*<Tab\.Navigator/);
        expect(read('screens/ChatScreen.tsx')).toMatch(/<GlassBackdrop>[\s\S]*<GlassStage over=/);
        expect(read('components/agent/LiveVoiceSession.tsx')).toContain('<GlassBackdrop night>');
    });

    it('what slides under the bars melts away, and never comes out by the edge', () => {
        const bar = read('design/FloatingTabBar.tsx');
        expect(bar).toContain('<Glass style={styles.bar} frost>');
        expect(bar).toContain('<EdgeCover edge="bottom"');
        const chat = read('screens/ChatScreen.tsx');
        expect(chat).toContain('<EdgeCover edge="top"');
        expect(chat).toContain('<EdgeCover edge="bottom"');
        for (const file of ['components/ChatHeader.tsx', 'components/ChatInput.tsx', 'components/CommitmentsStrip.tsx']) expect(read(file), file).toMatch(/<Glass [^>]*frost/);
        // Blurring what moves is only for phones with plenty to spare; the rest stop
        // the content at the end of the bar, so text never runs over text.
        const glass = read('design/Glass.tsx');
        expect(glass).toContain("useSyncExternalStore(onOrbLevel, orbLevel) === 'rich'");
        expect(glass).toContain('live ? middle - 10 : end - 8');
    });

    it('the newest message starts above the writing bar, and the oldest below the header', () => {
        const chat = read('screens/ChatScreen.tsx');
        expect(chat).toContain('paddingTop: barsBottom + 10, paddingBottom: barsTop + 10');
        expect(chat).toContain('setBarsTop(Math.round(e.nativeEvent.layout.height))');
        expect(chat).toContain('setBarsBottom(Math.round(e.nativeEvent.layout.height))');
    });

    it('a chat of two repeats no photo, and a deleted message has no bubble', () => {
        const item = read('components/MessageItem.tsx');
        expect(item).toContain('{!isMe && isGroup && (joinsBelow ? <View style={styles.senderAvatarContainer} /> : (');
        expect(item).toContain('isTombstoned ? styles.bubbleGone');
    });
});
