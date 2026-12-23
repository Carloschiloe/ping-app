import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const screen = readFileSync(join(__dirname, '../src/screens/CallScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('the call screen', () => {
    it('the picture fills the screen: the web view goes inside a frame of its own', () => {
        expect(screen).toMatch(/<View style=\{StyleSheet\.absoluteFill\}>\n\s*<WebView/);
    });

    it('hanging up has its own row, and the others share the width', () => {
        const row = screen.slice(screen.indexOf('<View style={styles.controlsRow}>'), screen.indexOf('<View style={styles.hangupCol}>\n'));
        for (const label of ['Micrófono', 'Altavoz', 'Cámara', 'Voltear', 'Resumir']) expect(row).toContain(label);
        expect(screen).toMatch(/controlCol: \{ flexGrow: 1, flexShrink: 1, flexBasis: 0/);
    });

    it('only the caller hears the tone, and it stops in every ending', () => {
        expect(screen).toContain('if (!isIncoming && !accepted.current && !everConnected.current) setRinging(true);');
        expect(screen.match(/setRinging\(true\)/g)).toHaveLength(1);
        // accepted by signal, no answer, hanging up, somebody in, accepted, connected
        expect(screen.match(/setRinging\(false\)/g)).toHaveLength(6);
    });

    it('says so when no phone could be notified', () => {
        expect(screen).toContain('notice?.notified === 0');
    });
});
