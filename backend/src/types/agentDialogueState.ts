import type { RetrievalTimeRange } from './retrieval';
import type { CanonicalCommitmentStatus } from '../utils/commitmentStatus';

// Bounded read continuity: only Core-derived scope is retained. Canonical
// entity IDs are references, not evidence or permissions: every follow-up
// must re-authorize them through the actor-scoped retrieval layer.
export interface AgentReadContext {
    kind: 'commitment_query';
    timeRange: RetrievalTimeRange | null;
    sourceTurnId: string;
    commitmentReferents?: Array<{
        rawText: string;
        entityType: 'commitment' | 'commitment_proposal';
        canonicalId?: string;
    }>;
    statuses?: CanonicalCommitmentStatus[] | null;
}

