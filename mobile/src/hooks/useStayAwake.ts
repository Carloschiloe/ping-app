import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

/** The screen does not turn off by itself (and lock the phone) while this is active. */
export function useStayAwake(tag: string, active = true): void {
    useEffect(() => {
        if (!active) return;
        void activateKeepAwakeAsync(tag).catch(() => undefined);
        return () => { void deactivateKeepAwake(tag).catch(() => undefined); };
    }, [tag, active]);
}
