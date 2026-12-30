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

    it('the speaker keeps the phone in call mode, so nobody hears themselves', () => {
        expect(screen).toContain('window.setAudioRoute(');
        // The old way only when the page says it could not.
        expect(screen).toContain('if (!page.ok) moveSoundFromApp();');
        expect(screen.match(/applyAudioRoute\(/g)).toHaveLength(4);
    });

    it('one speaker button, marked only when it is on; a voice call starts without it', () => {
        expect(screen).not.toMatch(/'ear'|Auricular/);
        expect(screen).toContain('isSpeaker && styles.controlBtnActive');
        expect(screen).toContain('useState(isVideo || handsFree);');
    });

    it('a voice call offers the camera too', () => {
        expect(screen).toContain('window.setCamera(');
        expect(screen).not.toMatch(/\{isVideo && \(/);
    });

    it('says where the summary of the call will be', () => {
        const hook = readFileSync(join(__dirname, '../src/hooks/useMeetingRecording.ts'), 'utf8');
        expect(hook).toContain('te llega a tu chat con Vorian');
        expect(hook).toContain("confirmLabel: 'Ver mi chat'");
    });
});
