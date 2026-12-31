import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Android asks the last one that registered first.
const listeners: (() => boolean)[] = [];
const focus = { now: true };
let cleanups: (() => void)[] = [];
vi.mock('react', () => ({
    useRef: (value: unknown) => ({ current: value }),
    useEffect: (run: () => void | (() => void)) => { const stop = run(); if (stop) cleanups.push(stop); },
}));
vi.mock('react-native', () => ({
    BackHandler: {
        addEventListener: (_name: string, listener: () => boolean) => {
            listeners.push(listener);
            return { remove: () => void listeners.splice(listeners.indexOf(listener), 1) };
        },
    },
}));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => focus.now }));

import { useBackToClose } from '../src/hooks/useBackToClose';

const pressBack = () => [...listeners].reverse().some((listener) => listener());

describe("the phone's back button closes what is open before leaving the screen", () => {
    beforeEach(() => { cleanups.forEach((stop) => stop()); cleanups = []; listeners.length = 0; focus.now = true; });

    it('closes it and does not leave', () => {
        const close = vi.fn();
        useBackToClose(true, close);
        expect(pressBack()).toBe(true);
        expect(close).toHaveBeenCalledOnce();
    });

    it('leaves the screen when nothing is open, or when another screen is in front', () => {
        useBackToClose(false, vi.fn());
        expect(pressBack()).toBe(false);
        focus.now = false;
        useBackToClose(true, vi.fn());
        expect(pressBack()).toBe(false);
    });

    it('covers searching in Chats and Pendientes, the calendar, the finished list and the attach panel', () => {
        const read = (file: string) => readFileSync(resolve(__dirname, '../src', file), 'utf8');
        expect(read('screens/ConversationsScreen.tsx')).toContain('useBackToClose(searchQuery.length > 0');
        const hoy = read('screens/HoyScreen.tsx');
        for (const open of ['calendarVisible', 'searchVisible', "view === 'historial'"]) expect(hoy).toContain(`useBackToClose(${open}`);
        expect(read('components/ChatInput.tsx')).toContain('useBackToClose(showActions && !recordingUri');
    });
});
