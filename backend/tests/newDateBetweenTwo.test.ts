import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const lifecycle = vi.hoisted(() => ({
    getCommitmentWriteView: vi.fn(),
    counterProposeCommitment: vi.fn(),
    editCommitment: vi.fn(),
    reassignCommitment: vi.fn(),
}));
vi.mock('../src/lib/supabaseAdmin', () => ({ supabaseAdmin: {} }));
vi.mock('../src/services/commitment.service', async (original) => ({ ...await original<object>(), ...lifecycle }));

import { computeCommitmentTransition } from '../src/utils/commitmentTransitions';
import { updateCommitment } from '../src/services/commitmentApplication.service';

const DATE = '2026-12-30T15:00:00.000Z';
const src = (file: string) => readFileSync(join(__dirname, '../src', file), 'utf8');

describe('a new date between two people', () => {
    beforeEach(() => vi.clearAllMocks());

    it('accepting it keeps the person who has to do it', () => {
        const { patch } = computeCommitmentTransition({
            action: 'accept', actorUserId: 'ana',
            commitment: { id: 'c', status: 'counter_proposal', ownerUserId: 'ana', assignedToUserId: 'beto', counterpartyContactId: null, dueAt: null, proposedDueAt: DATE },
        });
        expect(patch).toMatchObject({ status: 'accepted', assigned_to_user_id: 'beto', due_at: DATE });
    });

    it('the person it was given to proposes the date instead of failing', async () => {
        lifecycle.getCommitmentWriteView.mockResolvedValue({ owner_user_id: 'ana', assigned_to_user_id: 'beto' });
        await updateCommitment('beto', 'c', { due_at: DATE });
        expect(lifecycle.counterProposeCommitment).toHaveBeenCalledWith('beto', 'c', DATE);
        expect(lifecycle.editCommitment).not.toHaveBeenCalled();
    });

    it('the creator still changes it directly', async () => {
        lifecycle.getCommitmentWriteView.mockResolvedValue({ owner_user_id: 'ana', assigned_to_user_id: 'beto' });
        await updateCommitment('ana', 'c', { due_at: DATE });
        expect(lifecycle.editCommitment).toHaveBeenCalledWith('ana', 'c', { due_at: DATE });
        expect(lifecycle.counterProposeCommitment).not.toHaveBeenCalled();
    });

    it('the other person is told', () => {
        expect(src('services/commitment.service.ts')).toContain("type: 'commitment_counter_proposed'");
    });
});

describe('archived commitments', () => {
    it('send no reminders or notices and do not count as a clash', () => {
        const archived = ".is('archived_at', null)";
        expect(src('services/push.service.ts')).toContain(archived);
        expect(src('services/assistant/assistantInitiative.service.ts').split(archived)).toHaveLength(3);
        expect(src('services/commitment.service.ts').split('export const checkConflict')[1]).toContain(archived);
        expect(src('controllers/search.controller.ts')).toContain('if (row.archived_at) continue;');
    });
});
