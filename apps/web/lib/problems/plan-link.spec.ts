import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import type { LinkedProblem } from '../queries/problems';
import { invalidatePlanQueries, planItemIdFrom, problemHrefFromItem, problemProgressLine } from './plan-link';

const linked = (o: Partial<LinkedProblem> = {}): LinkedProblem => ({
  slug: 'two-sum', status: 'NOT_STARTED', submissions: 0, acceptedAtSubmission: null, solvedAfterViewingSolution: false, ...o,
});

describe('problemProgressLine', () => {
  it('says "Not started" with no submission', () => {
    expect(problemProgressLine(linked())).toBe('Not started');
  });

  it('counts the submissions of an attempt', () => {
    expect(problemProgressLine(linked({ status: 'ATTEMPTED', submissions: 1 }))).toBe('Attempted · 1 submission');
    expect(problemProgressLine(linked({ status: 'ATTEMPTED', submissions: 4 }))).toBe('Attempted · 4 submissions');
  });

  it('counts up to the first accepted submission, not the total', () => {
    expect(problemProgressLine(linked({ status: 'SOLVED', submissions: 6, acceptedAtSubmission: 1 }))).toBe(
      'Accepted in 1 submission',
    );
    expect(problemProgressLine(linked({ status: 'SOLVED', submissions: 6, acceptedAtSubmission: 3 }))).toBe(
      'Accepted in 3 submissions',
    );
  });

  it('adds that the solution was viewed first', () => {
    expect(
      problemProgressLine(linked({ status: 'SOLVED', submissions: 2, acceptedAtSubmission: 2, solvedAfterViewingSolution: true })),
    ).toBe('Accepted in 2 submissions, after viewing the solution');
  });

  it('does not mention the solution while the problem is not solved', () => {
    expect(problemProgressLine(linked({ status: 'ATTEMPTED', submissions: 2, solvedAfterViewingSolution: true }))).toBe(
      'Attempted · 2 submissions',
    );
  });
});

describe('planItemIdFrom', () => {
  it('reads the id of a plan item', () => {
    expect(planItemIdFrom('item:cmb1x2y3z0000abcd1234efgh')).toBe('cmb1x2y3z0000abcd1234efgh');
    expect(planItemIdFrom('item:member-a_item-1')).toBe('member-a_item-1');
  });

  it.each([
    null, undefined, '', 'item:', 'item', 'cmb1x2y3z', 'plan:abc', 'ITEM:abc', ' item:abc', 'item:abc ',
    'item:a/b', 'item:../settings', 'item:a?b=c', 'item:a#b', 'item:a%2Fb', 'item:a b', 'item:a\nb', 'item:abc\n',
    'item://example.com', 'item:https://example.com', 'javascript:alert(1)', `item:${'a'.repeat(65)}`,
  ])('ignores %j', (value) => {
    expect(planItemIdFrom(value)).toBeNull();
  });

  it('accepts an id of the longest length', () => {
    expect(planItemIdFrom(`item:${'a'.repeat(64)}`)).toBe('a'.repeat(64));
  });
});

describe('problemHrefFromItem', () => {
  it('opens the problem with the item it came from', () => {
    expect(problemHrefFromItem('two-sum', 'item-1')).toBe('/me/problems/two-sum?from=item%3Aitem-1');
  });

  it('round-trips through the query string', () => {
    const url = new URL(problemHrefFromItem('two-sum', 'member-a_item-1'), 'http://localhost');
    expect(planItemIdFrom(url.searchParams.get('from'))).toBe('member-a_item-1');
  });
});

describe('invalidatePlanQueries', () => {
  const seeded = () => {
    const client = new QueryClient();
    client.setQueryData(['me', 'home'], {});
    client.setQueryData(['me', 'item', 'item-1'], {});
    client.setQueryData(['me', 'item', 'item-2'], {});
    client.setQueryData(['problem-list'], []);
    return client;
  };
  const stale = (client: QueryClient, key: unknown[]) => client.getQueryState(key)?.isInvalidated;

  it('marks the home and the item the visit came from', () => {
    const client = seeded();
    invalidatePlanQueries(client, '?from=item%3Aitem-1');
    expect(stale(client, ['me', 'home'])).toBe(true);
    expect(stale(client, ['me', 'item', 'item-1'])).toBe(true);
    expect(stale(client, ['me', 'item', 'item-2'])).toBe(false);
    expect(stale(client, ['problem-list'])).toBe(false);
  });

  it.each(['', '?from=item-1', '?from=item%3A..%2Fitem-1', '?other=item%3Aitem-1'])('marks only the home for %j', (search) => {
    const client = seeded();
    invalidatePlanQueries(client, search);
    expect(stale(client, ['me', 'home'])).toBe(true);
    expect(stale(client, ['me', 'item', 'item-1'])).toBe(false);
    expect(stale(client, ['me', 'item', 'item-2'])).toBe(false);
  });
});
