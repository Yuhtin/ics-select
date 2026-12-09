import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { addDeliveredActivity, problemKeys, type ProblemDto, type ProblemListItemDto } from './problems';

const problem = (o: Partial<ProblemDto> = {}): ProblemDto => ({
  slug: 'two-sum', title: 'Two Sum', statement: 's', language: 'python', functionName: 'two_sum', params: [],
  returnType: 'list[int]', starterCode: 'def two_sum(): pass', comparison: 'EXACT', difficulty: 'EASY',
  sourceUrl: null, examples: [], activeSeconds: 0, ...o,
});
const LIST: ProblemListItemDto[] = [{ slug: 'two-sum', title: 'Two Sum', difficulty: 'EASY', topics: [], status: 'ATTEMPTED' }];

describe('addDeliveredActivity', () => {
  const client = () => new QueryClient();
  const seconds = (c: QueryClient, slug = 'two-sum') => c.getQueryData<ProblemDto>(problemKeys.detail(slug))?.activeSeconds;

  it('the problem page reads the problem from the key the pulses update', () => {
    expect(problemKeys.detail('two-sum')).toEqual(['problems', 'two-sum']);
  });

  it('adds the delivered seconds to the loaded problem', () => {
    const c = client();
    c.setQueryData(problemKeys.detail('two-sum'), problem({ activeSeconds: 1085 }));
    addDeliveredActivity(c, 'two-sum', 30);
    addDeliveredActivity(c, 'two-sum', 30);
    expect(seconds(c)).toBe(1145);
  });

  it('counts from zero for a problem loaded without the field', () => {
    const c = client();
    const { activeSeconds: _none, ...old } = problem();
    c.setQueryData(problemKeys.detail('two-sum'), old);
    addDeliveredActivity(c, 'two-sum', 12);
    expect(seconds(c)).toBe(12);
  });

  it('keeps every other field of the problem and gives it a new object', () => {
    const c = client();
    const before = problem({ activeSeconds: 60, hints: ['a'] });
    c.setQueryData(problemKeys.detail('two-sum'), before);
    addDeliveredActivity(c, 'two-sum', 30);
    const after = c.getQueryData<ProblemDto>(problemKeys.detail('two-sum'))!;
    expect(after).toEqual({ ...before, activeSeconds: 90 });
    expect(after).not.toBe(before);
    expect(before.activeSeconds).toBe(60);
  });

  it('a return visit: the cached value, the pulse of the last visit, a later reload and more pulses', () => {
    const c = client();
    // First visit: loaded with 18 minutes, two pulses delivered, then the page is left.
    c.setQueryData(problemKeys.detail('two-sum'), problem({ activeSeconds: 1080 }));
    addDeliveredActivity(c, 'two-sum', 30);
    addDeliveredActivity(c, 'two-sum', 30);
    // The final pulse of that visit is delivered after the page was left.
    addDeliveredActivity(c, 'two-sum', 12);
    // Second visit: the page opens on the cached problem, which already has every delivered second.
    expect(seconds(c)).toBe(1152);
    // A pulse of the new visit lands before the reload of the problem is answered.
    addDeliveredActivity(c, 'two-sum', 30);
    expect(seconds(c)).toBe(1182);
    // The reload arrives with what the API holds; the page shows that.
    c.setQueryData(problemKeys.detail('two-sum'), problem({ activeSeconds: 1182 }));
    expect(seconds(c)).toBe(1182);
    // More pulses go on top of the reloaded value.
    addDeliveredActivity(c, 'two-sum', 30);
    addDeliveredActivity(c, 'two-sum', 30);
    expect(seconds(c)).toBe(1242);
  });

  it('leaves a problem that is not loaded alone', () => {
    const c = client();
    addDeliveredActivity(c, 'two-sum', 30);
    expect(c.getQueryData(problemKeys.detail('two-sum'))).toBeUndefined();
    expect(c.getQueryCache().getAll()).toHaveLength(0);
  });

  it('touches only the entry of that problem: not the list, its cases, its submissions or another problem', () => {
    const c = client();
    const other = problem({ slug: 'valid-anagram', activeSeconds: 300 });
    const battery = { hash: 'h', cases: [] };
    const progress = { firstOpenedAt: '2026-12-09T15:00:00.000Z', solutionViewedAt: null, firstSolvedAt: null };
    c.setQueryData(problemKeys.detail('two-sum'), problem({ activeSeconds: 60 }));
    c.setQueryData(problemKeys.detail('valid-anagram'), other);
    c.setQueryData(problemKeys.list, LIST);
    c.setQueryData(problemKeys.battery('two-sum'), battery);
    c.setQueryData(problemKeys.submissions('two-sum'), []);
    c.setQueryData(problemKeys.progress('two-sum'), progress);
    const updatedAt = (key: readonly unknown[]) => c.getQueryState(key)!.dataUpdateCount;
    const keys = [
      problemKeys.list, problemKeys.detail('valid-anagram'), problemKeys.battery('two-sum'),
      problemKeys.submissions('two-sum'), problemKeys.progress('two-sum'),
    ];
    const before = keys.map(updatedAt);

    addDeliveredActivity(c, 'two-sum', 30);

    expect(seconds(c)).toBe(90);
    expect(keys.map(updatedAt)).toEqual(before);
    expect(c.getQueryData(problemKeys.list)).toBe(LIST);
    expect(c.getQueryData(problemKeys.detail('valid-anagram'))).toBe(other);
    expect(c.getQueryData(problemKeys.battery('two-sum'))).toBe(battery);
    expect(c.getQueryData(problemKeys.progress('two-sum'))).toBe(progress);
    expect(c.getQueryState(problemKeys.list)!.isInvalidated).toBe(false);
  });
});
