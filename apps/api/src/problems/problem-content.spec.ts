import { COMPARISON_MODES } from '@ics-select/shared';
import { PROBLEMS } from '../../scripts/problems';
import { validateProblemSeed } from './problem-seed';

const bySlug = (slug: string) => {
  const problem = PROBLEMS.find((p) => p.slug === slug);
  if (!problem) throw new Error(`problem "${slug}" is not authored`);
  return problem;
};

describe('authored problems', () => {
  it('have unique slugs', () => {
    const slugs = PROBLEMS.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(PROBLEMS.map((p) => [p.slug, p] as const))('%s is a valid seed with a known comparison mode', (_slug, p) => {
    expect(() => validateProblemSeed(p)).not.toThrow();
    expect(COMPARISON_MODES).toContain(p.comparison);
  });

  it('there is an example problem for each order-free comparison mode', () => {
    expect(bySlug('group-anagrams').comparison).toBe('ANY_ORDER_NESTED');
    expect(bySlug('top-k-frequent-elements').comparison).toBe('ANY_ORDER_OUTER');
  });

  // With a tie at the cut, more than one set of k values would be correct and
  // a single expected output could not describe them all.
  it('every Top K Frequent Elements case has a single correct set of values', () => {
    const p = bySlug('top-k-frequent-elements');
    for (const c of [...p.examples, ...p.battery]) {
      const [nums, k] = c.args as [number[], number];
      const count = new Map<number, number>();
      for (const n of nums) count.set(n, (count.get(n) ?? 0) + 1);
      const byFrequency = [...count.entries()].sort((a, b) => b[1] - a[1]);
      const frequencies = byFrequency.map(([, frequency]) => frequency);
      expect(k).toBeGreaterThanOrEqual(1);
      expect(k).toBeLessThanOrEqual(byFrequency.length);
      // undefined past the last distinct value: every value is in the answer.
      expect(frequencies[k - 1]).toBeGreaterThan(frequencies[k] ?? 0);
      const top = byFrequency.slice(0, k).map(([value]) => value);
      expect([...(c.expected as number[])].sort((a, b) => a - b)).toEqual(top.sort((a, b) => a - b));
    }
  });

  it('every Group Anagrams case places each input word in exactly one group', () => {
    const p = bySlug('group-anagrams');
    for (const c of [...p.examples, ...p.battery]) {
      const [strs] = c.args as [string[]];
      const groups = c.expected as string[][];
      expect(groups.flat().sort()).toEqual([...strs].sort());
      const keys = groups.map((g) => {
        const signatures = new Set(g.map((w) => [...w].sort().join('')));
        expect(signatures.size).toBe(1);
        return [...signatures][0];
      });
      expect(new Set(keys).size).toBe(keys.length);
    }
  });
});
