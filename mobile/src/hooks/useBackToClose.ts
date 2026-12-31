import { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

/**
 * While something is open on top of a screen (a search, a panel, a side page),
 * the phone's back button closes that and stays on the screen. Windows made
 * with Modal already do this by themselves.
 */
export function useBackToClose(open: boolean, close: () => void): void {
    const isFocused = useIsFocused();
    const latest = useRef(close);
    latest.current = close;
    const listening = open && isFocused;
    useEffect(() => {
        if (!listening) return;
        const back = BackHandler.addEventListener('hardwareBackPress', () => { latest.current(); return true; });
        return () => back.remove();
    }, [listening]);
}
