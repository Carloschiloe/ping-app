import { drivingNative } from '../../modules/vorian-alarm';

// A call keeps its microphone and its sound when the screen is locked with
// the button or another app is opened. Android takes the microphone away from
// an app that is not on the screen, unless it runs a service with a
// notification; the one of driving mode (app 1.0.6 and later) does the job.

let inCall = false;
let driving = false;
let off: (() => void) | null = null;

/** Starts holding the call. Only once the microphone is allowed and Vorian is on the screen. */
export function holdCall(onEndedFromNotification: () => void): () => void {
    inCall = true;
    if (!drivingNative.isRunning()) drivingNative.start();
    off?.();
    // "Terminar" on the notification: with driving mode on, it ends that mode
    // and the call goes on; otherwise it hangs up.
    const mine = drivingNative.on('onDrivingStopped', (body) => {
        if (!inCall || body?.by !== 'notification') return;
        if (!driving) onEndedFromNotification();
    });
    off = mine;
    let released = false;
    return () => {
        if (released) return;
        released = true;
        mine();
        // Another call took over: it is the one that lets go.
        if (off !== mine) return;
        off = null;
        inCall = false;
        if (!driving) drivingNative.stop();
    };
}

/** Driving mode turned on or off. Turning it off stops the service: a call going on takes it back. */
export function drivingHolds(on: boolean): void {
    driving = on;
    if (!on && inCall) drivingNative.start();
}
