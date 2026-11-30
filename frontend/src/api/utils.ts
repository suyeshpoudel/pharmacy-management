import type { PaginatedResponse } from '../types';

/**
 * Walks every page exposed by a DRF page-number paginated endpoint.
 * Used by aggregate views (dashboard, pickers) that need complete datasets.
 */
export async function fetchAllPages<T>(
  fetcher: (page: number) => Promise<PaginatedResponse<T>>
): Promise<T[]> {
  const firstPage = await fetcher(1);
  const results = [...firstPage.results];
  let page = 2;
  let next = firstPage.next;

  while (next && page <= 200) {
    const response = await fetcher(page);
    results.push(...response.results);
    next = response.next;
    page += 1;
  }

  return results;
}
