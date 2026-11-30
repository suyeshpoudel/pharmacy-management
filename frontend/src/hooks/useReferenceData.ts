import { useQuery } from '@tanstack/react-query';
import { branchesApi } from '../api/branches';
import { medicinesApi } from '../api/medicines';
import { fetchAllPages } from '../api/utils';

export function useAllBranches() {
  return useQuery({
    queryKey: ['branches', 'all'],
    queryFn: () => fetchAllPages((page) => branchesApi.list(page)),
    staleTime: 60_000,
  });
}

export function useAllMedicines() {
  return useQuery({
    queryKey: ['medicines', 'all'],
    queryFn: () => fetchAllPages((page) => medicinesApi.list({ page })),
    staleTime: 60_000,
  });
}
