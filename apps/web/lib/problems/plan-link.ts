import type { QueryClient } from '@tanstack/react-query';
import type { LinkedProblem } from '../queries/problems';

// The ids the API accepts: a short run of letters, digits, `_` and `-`.
const FROM_ITEM = /^item:([A-Za-z0-9_-]{1,64})$/;

/** The problem page, opened from the plan item `itemId`. */
export function problemHrefFromItem(slug: string, itemId: string): string {
  return `/me/problems/${encodeURIComponent(slug)}?from=${encodeURIComponent(`item:${itemId}`)}`;
}

/**
 * The plan item named by the page's `from` parameter (`item:<id>`), or null
 * when the parameter is absent or has any other shape.
 */
export function planItemIdFrom(from: string | null | undefined): string | null {
  return from?.match(FROM_ITEM)?.[1] ?? null;
}

const submissions = (n: number) => `${n} ${n === 1 ? 'submission' : 'submissions'}`;

/** Where the member stands on the problem linked to a plan item, in one line. */
export function problemProgressLine(problem: LinkedProblem): string {
  if (problem.status === 'SOLVED' && problem.acceptedAtSubmission !== null) {
    const accepted = `Accepted in ${submissions(problem.acceptedAtSubmission)}`;
    return problem.solvedAfterViewingSolution ? `${accepted}, after viewing the solution` : accepted;
  }
  if (problem.submissions > 0) return `Attempted · ${submissions(problem.submissions)}`;
  return 'Not started';
}

/**
 * A stored submission changes the progress shown with plan items: marks the
 * home, and the plan item named by the address (`search`, the page's query
 * string) when there is one, to be read again.
 */
export function invalidatePlanQueries(queryClient: QueryClient, search: string): void {
  void queryClient.invalidateQueries({ queryKey: ['me', 'home'], exact: true });
  const itemId = planItemIdFrom(new URLSearchParams(search).get('from'));
  if (itemId) void queryClient.invalidateQueries({ queryKey: ['me', 'item', itemId], exact: true });
}
