import { beforeEach, describe, expect, it, vi } from 'vitest';

// Who hears about an agreement, and what the notice says.

const db = vi.hoisted(() => ({
    profiles: [] as any[], responses: [] as any[], commitment: null as any,
    inFocus: [] as string[], rpc: {} as Record<string, any>, failProfiles: false,
}));
const send = vi.hoisted(() => vi.fn(async (_messages: any) => ({ data: [] as any[] })));

vi.mock('../src/services/notification.service', () => ({ NotificationService: { sendPushNotifications: send } }));
vi.mock('../src/services/focusMode.service', () => ({
    withoutPeopleInFocus: async (ids: string[]) => new Set(ids.filter((id) => !db.inFocus.includes(id))),
}));
vi.mock('../src/services/canonicalMemoryEvents.service', () => ({ dispatchCommitmentStatusMemoryEvent: vi.fn() }));
vi.mock('../src/utils/authz', () => ({
    assertConversationParticipant: vi.fn(), assertConversationParticipantReference: vi.fn(),
    assertMessageInConversation: vi.fn(async () => ({})), assertOwnContact: vi.fn(),
    assertCommitmentConversationParticipant: vi.fn(), assertCommitmentOwner: vi.fn(), assertCommitmentOwnerOrResponsible: vi.fn(),
}));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        rpc: async (name: string) => ({ data: db.rpc[name] ?? null, error: null }),
        from: (table: string) => {
            let ids: string[] | null = null;
            const result = () => {
                if (table === 'profiles') {
                    return db.failProfiles ? { data: null, error: new Error('down') }
                        : { data: db.profiles.filter((p) => !ids || ids.includes(p.id)), error: null };
                }
                if (table === 'commitment_proposal_responses') return { data: db.responses, error: null };
                return { data: db.commitment, error: null };
            };
            const chain: any = {
                in: (_column: string, value: string[]) => { ids = value; return chain; },
                single: async () => result(), maybeSingle: async () => result(),
                then: (ok: any, fail: any) => Promise.resolve(result()).then(ok, fail),
            };
            for (const step of ['select', 'eq', 'neq', 'order', 'limit']) chain[step] = () => chain;
            return chain;
        },
    },
}));

import { cancelCommitment, editCommitment, counterProposeCommitment } from '../src/services/commitment.service';
import { confirmProposal, createSharedProposal, rejectProposal, respondToSharedProposal } from '../src/services/commitmentProposal.service';

const DUE = '2026-12-24T18:00:00.000Z'; // 15:00 in Chile
const LATER = '2026-12-25T18:00:00.000Z';
const proposal = (extra = {}) => ({
    id: 'p1', title: 'Pagar el arriendo', type: 'task', status: 'pending', due_at: DUE,
    proposed_by_user_id: 'carlos', proposed_responsible_user_id: 'carlos', conversation_id: 'chat', ...extra,
});
const commitment = (extra = {}) => ({
    id: 'c1', title: 'Pagar el arriendo', type: 'task', status: 'accepted', due_at: DUE, proposal_id: 'p1',
    owner_user_id: 'carlos', assigned_to_user_id: 'carlos', conversation_id: 'chat', ...extra,
});
const answer = (participant_user_id: string, status = 'approved') => ({ participant_user_id, status });

/** The notices that went out, by person. Waits for the ones still on their way. */
async function notices(): Promise<Record<string, any>> {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const all = send.mock.calls.flatMap(([messages]) => messages);
    expect(new Set(all.map((m: any) => m.to)).size).toBe(all.length); // never two to the same person
    return Object.fromEntries(all.map((m: any) => [m.to.replace('token-', ''), m]));
}

beforeEach(() => {
    send.mockReset().mockResolvedValue({ data: [] });
    Object.assign(db, {
        profiles: ['carlos', 'ale', 'beto'].map((id) => ({
            id, full_name: { carlos: 'Carlos', ale: 'Alejandra', beto: 'Beto' }[id], timezone: 'America/Santiago', expo_push_token: `token-${id}`,
        })),
        responses: [answer('carlos'), answer('ale', 'pending')], commitment: null, inFocus: [], rpc: {}, failProfiles: false,
    });
});

describe('someone proposes', () => {
    const propose = (extra = {}) => {
        db.rpc.create_shared_commitment_proposal_with_responses = proposal(extra);
        return createSharedProposal('carlos', { title: 'x', conversation_id: 'chat' });
    };

    it('the other person hears, with the date; who proposed it does not', async () => {
        await propose();
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['ale']);
        expect(sent.ale).toMatchObject({
            title: 'Carlos te propone un acuerdo',
            body: '"Pagar el arriendo", el jueves 24 de diciembre a las 15:00. Ábrelo para responder.',
        });
        // No chat, and a commitment: that is what opens Pendientes on the phones already installed.
        expect(sent.ale.data).toEqual({ type: 'commitment_proposed', commitmentId: 'p1' });
    });

    it('says what is asked: a meeting, or something for that person to do', async () => {
        db.responses = [answer('carlos'), answer('ale', 'pending'), answer('beto', 'pending')];
        await propose({ proposed_responsible_user_id: 'ale' });
        const sent = await notices();
        expect(sent.ale.title).toBe('Carlos te pide algo');
        expect(sent.beto.title).toBe('Carlos te propone un acuerdo');
        send.mockClear();
        await propose({ type: 'meeting' });
        expect((await notices()).ale.title).toBe('Carlos te propone una reunión');
    });

    it('each one reads the time where they are; without a date there is none', async () => {
        db.profiles[1].timezone = 'Europe/Madrid';
        await propose();
        expect((await notices()).ale.body).toContain('a las 19:00');
        send.mockClear();
        await propose({ due_at: null });
        expect((await notices()).ale.body).toBe('"Pagar el arriendo". Ábrelo para responder.');
    });

    it('the same message scheduled twice does not notify again', async () => {
        db.commitment = proposal();
        await createSharedProposal('ale', { title: 'x', conversation_id: 'chat', message_id: 'm1' });
        expect(await notices()).toEqual({});
    });

    it('someone in focus mode is left alone', async () => {
        db.inFocus = ['ale'];
        await propose();
        expect(await notices()).toEqual({});
    });

    it('a failed notice never fails what the person did', async () => {
        send.mockRejectedValue(new Error('expo down'));
        await expect(propose()).resolves.toMatchObject({ id: 'p1' });
        await notices().catch(() => undefined);
        db.failProfiles = true;
        await expect(propose()).resolves.toMatchObject({ id: 'p1' });
    });
});

describe('someone answers', () => {
    const respond = (who: string, decision: any, result: any, options = {}) => {
        db.rpc.respond_to_commitment_proposal = result;
        return respondToSharedProposal(who, 'p1', decision, options);
    };

    it('yes, and it is agreed: the others hear it is settled', async () => {
        await respond('ale', 'approve', { proposal: proposal(), commitment: commitment(), responses: [answer('carlos'), answer('ale')] });
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['carlos']);
        expect(sent.carlos).toMatchObject({
            title: 'Alejandra aceptó',
            body: 'Quedó acordado: "Pagar el arriendo", el jueves 24 de diciembre a las 15:00.',
            data: { type: 'commitment_accepted', commitmentId: 'c1' },
        });
    });

    it('yes, with answers missing: only who proposed it', async () => {
        await respond('ale', 'approve', { proposal: proposal(), commitment: null, responses: [answer('carlos'), answer('ale'), answer('beto', 'pending')] });
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['carlos']);
        expect(sent.carlos.body).toBe('"Pagar el arriendo". Falta 1 respuesta.');
    });

    it('no: everybody, with the reason', async () => {
        await respond('ale', 'reject', { proposal: proposal({ status: 'rejected' }), responses: [answer('carlos'), answer('ale', 'rejected'), answer('beto', 'pending')] }, { reason: ' No puedo ' });
        const sent = await notices();
        expect(Object.keys(sent).sort()).toEqual(['beto', 'carlos']);
        expect(sent.carlos).toMatchObject({ title: 'Alejandra no aceptó', body: '"Pagar el arriendo": No puedo' });
    });

    it('another date: everybody has to answer again', async () => {
        await respond('ale', 'counter_propose', { proposal: proposal({ due_at: LATER }), responses: [answer('carlos', 'pending'), answer('ale', 'counter_proposed'), answer('beto', 'pending')] }, { proposedDueAt: LATER });
        const sent = await notices();
        expect(Object.keys(sent).sort()).toEqual(['beto', 'carlos']);
        expect(sent.carlos).toMatchObject({
            title: 'Alejandra propone otra fecha',
            body: '"Pagar el arriendo": el viernes 25 de diciembre a las 15:00. Ábrelo para responder.',
            data: { type: 'commitment_counter_proposed', commitmentId: 'p1' },
        });
    });

    it('whoever proposed it takes it back', async () => {
        db.rpc.reject_commitment_proposal_with_evidence = proposal({ status: 'rejected' });
        await rejectProposal('carlos', 'p1');
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['ale']);
        expect(sent.ale.title).toBe('Carlos retiró su propuesta');
    });
});

describe('what was already agreed changes', () => {
    const edit = (before: string | null, after: string | null, patch: any = { due_at: after }) => {
        db.commitment = { due_at: before };
        db.rpc.edit_commitment_with_evidence = commitment({ due_at: after });
        return editCommitment('carlos', 'c1', patch);
    };

    it('a new date: also who agreed to it without having to do it', async () => {
        await edit(DUE, LATER);
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['ale']);
        expect(sent.ale).toMatchObject({
            title: 'Carlos cambió la fecha',
            body: '"Pagar el arriendo": ahora es el viernes 25 de diciembre a las 15:00.',
        });
    });

    it('saving with the same date, or changing only the title, is no news', async () => {
        await edit('2026-12-24T18:00:00+00:00', DUE);
        await edit(DUE, DUE, { title: 'Pagar arriendo' });
        expect(await notices()).toEqual({});
    });

    it('a meeting called off: the other one hears, though nobody was put in charge', async () => {
        db.commitment = commitment({ type: 'meeting' });
        db.rpc.apply_commitment_transition_with_evidence = commitment({ type: 'meeting', status: 'cancelled' });
        await cancelCommitment('carlos', 'c1', 'Estoy enfermo');
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['ale']);
        expect(sent.ale).toMatchObject({ title: 'Reunión cancelada', body: 'Carlos canceló "Pagar el arriendo": Estoy enfermo' });
    });

    it('the person in charge asks for another date', async () => {
        db.commitment = commitment({ assigned_to_user_id: 'ale' });
        db.rpc.apply_commitment_transition_with_evidence = commitment({ assigned_to_user_id: 'ale', status: 'counter_proposal' });
        await counterProposeCommitment('ale', 'c1', LATER);
        const sent = await notices();
        expect(Object.keys(sent)).toEqual(['carlos']);
        expect(sent.carlos.body).toContain('el viernes 25 de diciembre a las 15:00');
        expect(sent.carlos.data.conversationId).toBeUndefined();
    });

    it('my own things notify nobody; something written down for another, that person', async () => {
        db.rpc.confirm_commitment_proposal = commitment();
        await confirmProposal('carlos', 'p1');
        expect(await notices()).toEqual({});
        db.rpc.confirm_commitment_proposal = commitment({ assigned_to_user_id: 'ale' });
        await confirmProposal('carlos', 'p1');
        expect((await notices()).ale.title).toBe('Carlos te encargó algo');
    });
});
