import { describe, expect, it, vi } from 'vitest';
import { createSupabaseAdminMock, setSupabaseAdminMock, supabaseAdminMockModule } from './helpers/supabaseMock';

vi.mock('../src/lib/supabaseAdmin', () => supabaseAdminMockModule());

import { rememberFactExecutor } from '../src/services/toolExecutors/rememberFactExecutor';

describe('asking Vorian to remember several things', () => {
    it('a new one never replaces what was remembered before', async () => {
        const mock = createSupabaseAdminMock({
            memory_records: [
                { data: null, error: null }, // the same text is not there yet
                { data: { id: 'old', object_value: 'Mi jefe se llama Pedro', observed_at: '2026-11-01T12:00:00Z', evidence_refs: [] }, error: null },
            ],
            'rpc:insert_memory_record_with_evidence_atomic': [{ data: [{ memory_id: 'new' }], error: null }],
        });
        setSupabaseAdminMock(mock);

        const outcome = await rememberFactExecutor.execute(
            { actorUserId: 'u1', idempotencyKey: '11111111-2222-4333-8444-555555555555', traceId: 't' } as any,
            { factContent: 'Soy alérgico al maní' },
        );

        const insert = mock.getRpcCalls().find((call) => call.name === 'insert_memory_record_with_evidence_atomic');
        expect(insert?.args.p_supersedes_id).toBeNull();
        expect(insert?.args.p_memory_record).toMatchObject({ status: 'active', object_value: 'Soy alérgico al maní' });
        expect(outcome).toMatchObject({ status: 'succeeded', verified: true, resultRef: { memoryRecordId: 'new', status: 'active' } });
    });
});
