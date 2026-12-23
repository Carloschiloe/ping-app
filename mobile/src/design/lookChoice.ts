import { useSyncExternalStore } from 'react';
import { Appearance, AppState } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { applyLook, currentLook, type Look } from './tokens';
import { isMicBusy, onMicBusyChange } from '../utils/micBusy';

// Claro, Oscuro or Automático (whatever the phone uses). Kept on this phone.

export type LookChoice = Look | 'auto';

const KEY = 'vorian.look';

let choice: LookChoice = 'auto';
const listeners = new Set<() => void>();
// Says when repainting would cost the person something: a call, a message being written.
let isBusy: () => boolean = () => false;

const wanted = (): Look => (choice === 'auto' ? (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') : choice);

function repaint(): void {
    if (applyLook(wanted())) listeners.forEach((listener) => listener());
}

/** Follows the phone, but waits while a call or a conversation is open. */
export function settleLook(): void {
    if (!isMicBusy() && !isBusy()) repaint();
}

// The phone's keyboard, menus and dialogs follow the same choice.
function tellPhone(): void {
    try {
        Appearance.setColorScheme?.(choice === 'auto' ? 'unspecified' : choice);
    } catch { /* they stay as they were */ }
}

// The installed app starts out dark; the phone's own mode comes a moment after asking.
function phoneAnswer(): Promise<void> {
    return new Promise((resolve) => {
        const done = () => { clearTimeout(timer); heard.remove(); resolve(); };
        const timer = setTimeout(done, 200);
        const heard = Appearance.addChangeListener(done);
    });
}

/** Reads the choice before the first screen is drawn, so it never flashes the other one. */
export async function loadLook(): Promise<void> {
    try {
        const saved = await AsyncStorage.getItem(KEY);
        if (saved === 'light' || saved === 'dark') choice = saved;
    } catch { /* follows the phone */ }
    tellPhone();
    if (choice === 'auto') await phoneAnswer();
    repaint();
    Appearance.addChangeListener(settleLook);
    AppState.addEventListener('change', (state) => { if (state === 'active') settleLook(); });
    onMicBusyChange((busy) => { if (!busy) setTimeout(settleLook, 0); });
}

export const lookChoice = (): LookChoice => choice;

export function chooseLook(next: LookChoice): void {
    choice = next;
    tellPhone();
    repaint();
    void AsyncStorage.setItem(KEY, next).catch(() => undefined);
}

export function setLookBusyCheck(check: () => boolean): void {
    isBusy = check;
}

/** The look on screen; whoever uses it is drawn again when it changes. */
export function useLook(): Look {
    return useSyncExternalStore(
        (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        currentLook,
    );
}
