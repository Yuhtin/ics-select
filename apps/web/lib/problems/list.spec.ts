import { describe, expect, it } from 'vitest';
import { sortLibraryItems } from '../library/sort';
import type { ComingSoonProblemDto, ProblemListItemDto, ProblemTopicDto } from '../queries/problems';
import { inScope, knownFilters, listEntries, readProblemFilters, topicsOf, visibleProblems, writeProblemFilters, type ProblemFilters } from './list';

const topic = (slug: string, topicOrder: number, isPrimary: boolean, order: number | null = null): ProblemTopicDto => ({
  id: `t-${slug}`, slug, label: slug, isPrimary, order, topicOrder,
});
const problem = (slug: string, o: Partial<ProblemListItemDto>): ProblemListItemDto => ({
  slug, title: slug, difficulty: 'EASY', topics: [], status: 'NOT_STARTED', ...o,
});

const authored = [
  problem('top-k', { difficulty: 'MEDIUM', topics: [topic('array', 0, true, 20), topic('heap', 8, false, 1)] }),
  problem('unlinked', { difficulty: null }),
  problem('heapify', { difficulty: 'HARD', status: 'ATTEMPTED', topics: [topic('heap', 8, true, 4)] }),
  problem('two-sum', { status: 'SOLVED', topics: [topic('array', 0, true, 8), topic('hashmap', 1, false)] }),
];
const problems = listEntries(authored);
const ANY: ProblemFilters = { topic: null, difficulty: null, status: null, availableOnly: true };
const slugs = (filters: Partial<ProblemFilters>) =>
  visibleProblems(problems, { ...ANY, ...filters }).map((p) => (p.available === false ? p.title : p.slug));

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
    const filters: ProblemFilters = { topic: 'array', difficulty: 'HARD', status: 'ATTEMPTED', availableOnly: true };
    expect(writeProblemFilters(filters)).toBe('topic=array&difficulty=HARD&status=ATTEMPTED');
    expect(readProblemFilters(new URLSearchParams(writeProblemFilters(filters)))).toEqual(filters);
  });

  it('writes nothing when no filter is set', () => {
    expect(writeProblemFilters(ANY)).toBe('');
  });

  it('writes the availability filter only when it is off, and reads anything else as on', () => {
    const all: ProblemFilters = { ...ANY, topic: 'tree', availableOnly: false };
    expect(writeProblemFilters(all)).toBe('topic=tree&available=0');
    expect(readProblemFilters(new URLSearchParams('topic=tree&available=0'))).toEqual(all);
    expect(readProblemFilters(new URLSearchParams('available=1')).availableOnly).toBe(true);
    expect(readProblemFilters(new URLSearchParams('available=')).availableOnly).toBe(true);
    expect(readProblemFilters(new URLSearchParams('')).availableOnly).toBe(true);
  });

  it('ignores a difficulty or status that does not exist', () => {
    expect(readProblemFilters(new URLSearchParams('difficulty=easy&status=DONE&topic='))).toEqual(ANY);
  });
});

describe('problems that are not on the platform yet', () => {
  const soon = (title: string, o: Partial<ComingSoonProblemDto>): ComingSoonProblemDto => ({
    title, number: 1, url: `https://leetcode.com/problems/${title}/`, difficulty: 'EASY', topics: [], ...o,
  });
  const mixed = listEntries(authored, [
    soon('contains-duplicate', { topics: [topic('array', 0, true, 7), topic('hashmap', 1, false)] }),
    soon('3sum', { difficulty: 'MEDIUM', topics: [topic('array', 0, true, 15)] }),
    soon('last-stone', { topics: [topic('heap', 8, true, 2)] }),
    soon('same-tree', { topics: [topic('tree', 6, true, 8)] }),
    // No manual order in its topic: placed by difficulty, then by title.
    soon('zigzag', { topics: [topic('heap', 8, true)] }),
    soon('alpha', { topics: [topic('heap', 8, true)] }),
  ]);
  const ALL: ProblemFilters = { ...ANY, availableOnly: false };
  const names = (filters: Partial<ProblemFilters>) =>
    visibleProblems(mixed, { ...ALL, ...filters }).map((p) => (p.available === false ? `soon:${p.title}` : p.slug));

  it('are hidden while only the available ones are listed', () => {
    expect(names({ availableOnly: true })).toEqual(['two-sum', 'top-k', 'heapify', 'unlinked']);
    expect(inScope(mixed, ANY)).toHaveLength(4);
    expect(inScope(mixed, ALL)).toHaveLength(10);
  });

  it('come after the available problems of the same topic, each part in learning order', () => {
    expect(names({})).toEqual([
      'two-sum', 'top-k', 'soon:contains-duplicate', 'soon:3sum',
      'soon:same-tree',
      'heapify', 'soon:last-stone', 'soon:alpha', 'soon:zigzag',
      'unlinked',
    ]);
  });

  it('each group is in the order the shared comparator gives it alone', () => {
    const order = { array: 0, hashmap: 1, tree: 6, heap: 8 };
    const listed = visibleProblems(mixed, ALL);
    for (const available of [true, false]) {
      const group = listed.filter((p) => p.available === available);
      expect(group).toEqual(sortLibraryItems(mixed.filter((p) => p.available === available), order));
    }
  });

  it('follow the topic and difficulty filters', () => {
    expect(names({ topic: 'heap' })).toEqual(['top-k', 'heapify', 'soon:last-stone', 'soon:alpha', 'soon:zigzag']);
    expect(names({ topic: 'tree' })).toEqual(['soon:same-tree']);
    expect(names({ difficulty: 'MEDIUM' })).toEqual(['top-k', 'soon:3sum']);
    expect(names({ topic: 'hashmap', difficulty: 'EASY' })).toEqual(['two-sum', 'soon:contains-duplicate']);
    expect(names({ difficulty: 'EASY' }).filter((n) => n.startsWith('soon:'))).toEqual([
      'soon:contains-duplicate', 'soon:same-tree', 'soon:last-stone', 'soon:alpha', 'soon:zigzag',
    ]);
  });

  it('never match a status filter', () => {
    expect(names({ status: 'NOT_STARTED' })).toEqual(['top-k', 'unlinked']);
    expect(names({ topic: 'tree', status: 'NOT_STARTED' })).toEqual([]);
  });

  it('offer their topics only while they are listed', () => {
    expect(topicsOf(inScope(mixed, ALL)).map((t) => t.slug)).toEqual(['array', 'hashmap', 'tree', 'heap']);
    expect(topicsOf(inScope(mixed, ANY)).map((t) => t.slug)).toEqual(['array', 'hashmap', 'heap']);
    expect(knownFilters({ ...ALL, topic: 'tree' }, mixed).topic).toBe('tree');
    expect(knownFilters({ ...ANY, topic: 'tree' }, mixed).topic).toBeNull();
  });

  it('a topic that only they cover is known while they are listed and dropped once they are not', () => {
    const address: ProblemFilters = { ...ALL, topic: 'tree', difficulty: 'EASY' };
    expect(knownFilters(address, mixed)).toEqual(address);
    // Turning the availability filter back on.
    expect(knownFilters({ ...knownFilters(address, mixed), availableOnly: true }, mixed)).toEqual({ ...ANY, difficulty: 'EASY' });
    // Listed, but the answer has no such rows: the topic names nothing.
    expect(knownFilters(address, problems)).toEqual({ ...ALL, difficulty: 'EASY' });
  });
});
