import { describe, expect, it, vi } from 'vitest';
import { briefingOnce, isRepeatedBriefing, quietLiveVoice, takeLiveVoice } from '../src/utils/oneLiveVoice';

describe('Vorian has one voice', () => {
    it('the newest one keeps it and the one before goes silent, once', () => {
        const first = vi.fn();
        const second = vi.fn();
        const leaveFirst = takeLiveVoice(first);
        const leaveSecond = takeLiveVoice(second);
        expect(first).toHaveBeenCalledTimes(1);
        // The old one leaving must not free the microphone of the new one.
        expect(leaveFirst()).toBe(false);
        expect(second).not.toHaveBeenCalled();
        expect(leaveSecond()).toBe(true);
        takeLiveVoice(vi.fn())();
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).not.toHaveBeenCalled();
    });
    it('can be silenced before something new is said', () => {
        const talking = vi.fn();
        const leave = takeLiveVoice(talking);
        quietLiveVoice();
        quietLiveVoice();
        expect(talking).toHaveBeenCalledTimes(1);
        // Nobody took it after: the microphone has to be freed.
        expect(leave()).toBe(true);
    });
    it('asks for the summary once for each person, and again after a failure', async () => {
        const ask = vi.fn(async () => 'Hoy tienes…');
        expect(await Promise.all([briefingOnce('ana', ask), briefingOnce('ana', ask)])).toEqual(['Hoy tienes…', 'Hoy tienes…']);
        expect(ask).toHaveBeenCalledTimes(1);
        await briefingOnce('beto', ask);
        expect(ask).toHaveBeenCalledTimes(2);
        const fails = vi.fn(async () => { throw new Error('sin red'); });
        await expect(briefingOnce('carla', fails)).rejects.toThrow();
        await briefingOnce('carla', ask);
        expect(ask).toHaveBeenCalledTimes(3);
    });
    it('knows a repeated summary from the one of another day', () => {
        expect(isRepeatedBriefing(true, 1_000, 8_000)).toBe(true);
        expect(isRepeatedBriefing(true, 1_000, 86_400_000)).toBe(false);
        expect(isRepeatedBriefing(false, 1_000, 8_000)).toBe(false);
        expect(isRepeatedBriefing(true, null, 8_000)).toBe(false);
    });
});
