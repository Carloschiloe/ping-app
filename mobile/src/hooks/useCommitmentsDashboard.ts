import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../api/client';

// Every commitment and proposal of the user, the same list Pendientes shows
// (same cache entry): whoever reads it here never disagrees with that screen.
export async function fetchCommitmentsDashboard(): Promise<any[]> {
    const [confirmed, proposals] = await Promise.all([
        apiClient.get('/commitments'),
        apiClient.get('/commitment-proposals'),
    ]);
    return [...(confirmed || []), ...(proposals || [])];
}

export function useCommitmentsDashboard(enabled = true) {
    return useQuery({ queryKey: ['all-commitments-dashboard'], queryFn: fetchCommitmentsDashboard, enabled });
}
