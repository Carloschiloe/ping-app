import { describe, expect, it, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({ authorized: true, row: null as any }));
vi.mock('../src/lib/supabaseAdmin', () => ({
    supabaseAdmin: {
        rpc: async () => ({ data: state.authorized ? [{ id: 'a1', bucket: 'b', object_path: 'p' }] : [], error: null }),
        from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.row, error: null }) }) }) }),
    },
}));

import { getMessageAttachmentTranscript } from '../src/services/attachmentApplication.service';

describe('driving mode: the words of an audio', () => {
    beforeEach(() => { state.authorized = true; state.row = null; });

    it('gives the text once the server wrote it out', async () => {
        state.row = { status: 'completed', transcript_text: ' Mamá, ¿vas a venir mañana a las seis? ' };
        await expect(getMessageAttachmentTranscript('u', 'a1')).resolves.toEqual({ status: 'completed', text: 'Mamá, ¿vas a venir mañana a las seis?' });
    });

    it('says pending while it is being written out, and unavailable when it failed', async () => {
        await expect(getMessageAttachmentTranscript('u', 'a1')).resolves.toMatchObject({ status: 'pending' });
        state.row = { status: 'processing', transcript_text: null };
        await expect(getMessageAttachmentTranscript('u', 'a1')).resolves.toMatchObject({ status: 'pending' });
        state.row = { status: 'failed', transcript_text: null };
        await expect(getMessageAttachmentTranscript('u', 'a1')).resolves.toMatchObject({ status: 'unavailable' });
    });

    it('refuses someone who cannot play the audio', async () => {
        state.authorized = false;
        state.row = { status: 'completed', transcript_text: 'secreto' };
        await expect(getMessageAttachmentTranscript('u', 'a1')).rejects.toMatchObject({ statusCode: 403 });
    });
});
