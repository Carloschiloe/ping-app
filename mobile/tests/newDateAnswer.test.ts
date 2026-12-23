import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getCommitmentPrimaryAction } from '../src/utils/commitmentPrimaryAction';

const read = (file: string) => readFileSync(join(__dirname, '../src', file), 'utf8');
const item = { status: 'counter_proposal', owner_user_id: 'ana', assigned_to_user_id: 'beto' };

describe('a new date proposed on a commitment', () => {
    it('is answered by the person it waits on, not by the one who proposed it', () => {
        const waitingOnBeto = { ...item, waiting_on_user_id: 'beto' };
        expect(getCommitmentPrimaryAction(waitingOnBeto, 'beto')).toBe('accept');
        expect(getCommitmentPrimaryAction(waitingOnBeto, 'ana')).toBe('waiting');
        const waitingOnAna = { ...item, waiting_on_user_id: 'ana' };
        expect(getCommitmentPrimaryAction(waitingOnAna, 'ana')).toBe('accept');
        expect(getCommitmentPrimaryAction(waitingOnAna, 'beto')).toBe('waiting');
        expect(getCommitmentPrimaryAction(waitingOnAna, 'carla')).toBe('waiting');
    });

    it('is never frozen when it waits on nobody in the app', () => {
        expect(getCommitmentPrimaryAction({ ...item, assigned_to_user_id: null, waiting_on_user_id: null }, 'ana')).toBe('accept');
    });

    it('shows the date being accepted, and a failed change of date is said', () => {
        expect(read('components/compromisos/ConfirmCommitmentModal.tsx')).toContain('¿Aceptar la nueva fecha?');
        expect(read('screens/HoyScreen.tsx')).toContain("Alert.alert('No se pudo cambiar la fecha'");
    });
});
