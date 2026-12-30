import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ running: false, listeners: new Set<(body: any) => void>() }));
vi.mock('../modules/vorian-alarm', () => ({
    drivingNative: {
        start: () => { native.running = true; return true; },
        stop: () => { native.running = false; },
        isRunning: () => native.running,
        on: (_: string, listener: (body: any) => void) => { native.listeners.add(listener); return () => native.listeners.delete(listener); },
    },
}));

import { drivingHolds, holdCall } from '../src/utils/callInBackground';

const pressEnd = () => { native.running = false; [...native.listeners].forEach((l) => l({ by: 'notification' })); };

describe('a call with the phone locked', () => {
    beforeEach(() => { drivingHolds(false); native.running = false; native.listeners.clear(); });

    it('is held while it lasts and let go at the end', () => {
        const release = holdCall(vi.fn());
        expect(native.running).toBe(true);
        release();
        release();
        expect(native.running).toBe(false);
        expect(native.listeners.size).toBe(0);
    });

    it('"Terminar" on the notification hangs up', () => {
        const hangup = vi.fn();
        const release = holdCall(hangup);
        pressEnd();
        expect(hangup).toHaveBeenCalledTimes(1);
        release();
    });

    it('ending the call does not end driving mode', () => {
        native.running = true;
        drivingHolds(true);
        holdCall(vi.fn())();
        expect(native.running).toBe(true);
    });

    it('ending driving mode does not cut the call', () => {
        native.running = true;
        drivingHolds(true);
        const hangup = vi.fn();
        const release = holdCall(hangup);
        pressEnd();
        drivingHolds(false);
        expect(hangup).not.toHaveBeenCalled();
        expect(native.running).toBe(true);
        release();
        expect(native.running).toBe(false);
    });

    it('a second call keeps it when the first one closes', () => {
        const first = holdCall(vi.fn());
        const second = holdCall(vi.fn());
        first();
        expect(native.running).toBe(true);
        second();
        expect(native.running).toBe(false);
    });
});

describe('the phone does not lock by itself', () => {
    const read = (file: string) => readFileSync(resolve(__dirname, '../src', file), 'utf8').replace(/\r\n/g, '\n');
    it('in a call, recording a voice note or with driving mode on the screen', () => {
        expect(read('screens/CallScreen.tsx')).toContain("useStayAwake('vorian-call');");
        expect(read('hooks/useAudioRecorder.ts')).toContain("useStayAwake('vorian-voice-note', isRecording);");
        expect(read('screens/DrivingScreen.tsx')).toContain("useStayAwake('vorian-driving', on);");
    });
    it('the driving buttons are outside the page that scrolls', () => {
        const footer = read('screens/DrivingScreen.tsx').split('</ScrollView>')[1];
        expect(footer).toContain('onPress={start}');
        expect(footer).toContain('onPress={stop}');
    });
});
