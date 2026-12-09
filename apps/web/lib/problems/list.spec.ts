import { describe, expect, it } from 'vitest';
import type { ProblemListItemDto, ProblemTopicDto } from '../queries/problems';
import { knownFilters, readProblemFilters, topicsOf, visibleProblems, writeProblemFilters, type ProblemFilters } from './list';

const topic = (slug: string, topicOrder: number, isPrimary: boolean, order: number | null = null): ProblemTopicDto => ({
  id: `t-${slug}`, slug, label: slug, isPrimary, order, topicOrder,
});
const problem = (slug: string, o: Partial<ProblemListItemDto>): ProblemListItemDto => ({
  slug, title: slug, difficulty: 'EASY', topics: [], status: 'NOT_STARTED', ...o,
});

const problems = [
  problem('top-k', { difficulty: 'MEDIUM', topics: [topic('array', 0, true, 20), topic('heap', 8, false, 1)] }),
  problem('unlinked', { difficulty: null }),
  problem('heapify', { difficulty: 'HARD', status: 'ATTEMPTED', topics: [topic('heap', 8, true, 4)] }),
  problem('two-sum', { status: 'SOLVED', topics: [topic('array', 0, true, 8), topic('hashmap', 1, false)] }),
];
const ANY: ProblemFilters = { topic: null, difficulty: null, status: null };
const slugs = (filters: Partial<ProblemFilters>) => visibleProblems(problems, { ...ANY, ...filters }).map((p) => p.slug);

describe('visibleProblems', () => {
  it('lists every problem in learning order, problems without a topic last', () => {
    expect(slugs({})).toEqual(['two-sum', 'top-k', 'heapify', 'unlinked']);
  });

  it('filters by any topic the problem covers and orders by the rows of that topic', () => {
    expect(slugs({ topic: 'heap' })).toEqual(['top-k', 'heapify']);
    expect(slugs({ topic: 'hashmap' })).toEqual(['two-sum']);
  });

  it('filters by difficulty and by status, combined with the topic', () => {
    expect(slugs({ difficulty: 'MEDIUM' })).toEqual(['top-k']);
    expect(slugs({ status: 'SOLVED' })).toEqual(['two-sum']);
    expect(slugs({ status: 'NOT_STARTED' })).toEqual(['top-k', 'unlinked']);
    expect(slugs({ topic: 'array', status: 'SOLVED', difficulty: 'EASY' })).toEqual(['two-sum']);
    expect(slugs({ topic: 'heap', status: 'SOLVED' })).toEqual([]);
  });

  it('a topic no problem covers matches nothing, and knownFilters drops it', () => {
    expect(slugs({ topic: 'graph' })).toEqual([]);
    expect(knownFilters({ ...ANY, topic: 'graph', status: 'SOLVED' }, problems)).toEqual({ ...ANY, status: 'SOLVED' });
    expect(knownFilters({ ...ANY, topic: 'heap' }, problems)).toEqual({ ...ANY, topic: 'heap' });
  });
});

describe('topicsOf', () => {
  it('lists each covered topic once, in study sequence', () => {
    expect(topicsOf(problems).map((t) => t.slug)).toEqual(['array', 'hashmap', 'heap']);
  });
});

describe('filters in the query string', () => {
  it('round-trips the filters', () => {
    const filters: ProblemFilters = { topic: 'array', difficulty: 'HARD', status: 'ATTEMPTED' };
    expect(writeProblemFilters(filters)).toBe('topic=array&difficulty=HARD&status=ATTEMPTED');
    expect(readProblemFilters(new URLSearchParams(writeProblemFilters(filters)))).toEqual(filters);
  });

  it('writes nothing when no filter is set', () => {
    expect(writeProblemFilters(ANY)).toBe('');
  });

  it('ignores a difficulty or status that does not exist', () => {
    expect(readProblemFilters(new URLSearchParams('difficulty=easy&status=DONE&topic='))).toEqual(ANY);
  });
});
