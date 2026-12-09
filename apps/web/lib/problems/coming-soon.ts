import { ApiErrorResponse } from '../api/client';
import type { ComingSoonProblemDto } from '../queries/problems';

/**
 * The answer of `request` as the list of problems still to come. A 404 means
 * the API has no such route: there is nothing to list. Any other failure is
 * passed on.
 */
export async function comingSoonOrNone(request: () => Promise<unknown>): Promise<ComingSoonProblemDto[]> {
  try {
    const rows = await request();
    return Array.isArray(rows) ? (rows as ComingSoonProblemDto[]) : [];
  } catch (error) {
    if (error instanceof ApiErrorResponse && error.status === 404) return [];
    throw error;
  }
}
