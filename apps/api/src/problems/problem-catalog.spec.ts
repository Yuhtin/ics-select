import { PROBLEMS } from '../../scripts/problems';
import { PROBLEM_CATALOG } from '../../scripts/problems/catalog';
import { ITEMS } from '../../scripts/seed-library';
import {
  catalogEntryUrl,
  catalogIssues,
  catalogProgress,
  isLeetcodeProblemUrl,
  leetcodeSlug,
  type ProblemCatalogEntry,
} from './problem-catalog';
import { problemSetIssues, type LibraryItemRef, type ProblemSeed } from './problem-seed';

describe('the versioned catalog', () => {
  it('has unique slugs and unique LeetCode numbers', () => {
    expect(new Set(PROBLEM_CATALOG.map((e) => e.slug)).size).toBe(PROBLEM_CATALOG.length);
    expect(new Set(PROBLEM_CATALOG.map((e) => e.lc)).size).toBe(PROBLEM_CATALOG.length);
  });

  it('places every entry in wave 1, 2 or 3', () => {
    expect(PROBLEM_CATALOG.filter((e) => ![1, 2, 3].includes(e.wave))).toEqual([]);
  });

  it('names only PROBLEM items of the library seed, by title and URL', () => {
    const seeded = new Set(ITEMS.filter((i) => i.format === 'PROBLEM').map((i) => `${i.title}\n${i.url}`));
    expect(PROBLEM_CATALOG.filter((e) => !seeded.has(`${e.seedTitle}\n${catalogEntryUrl(e)}`))).toEqual([]);
  });

  it('covers every LeetCode problem of the library seed', () => {
    const planned = new Set(PROBLEM_CATALOG.map(catalogEntryUrl));
    const missing = ITEMS.filter((i) => i.format === 'PROBLEM' && isLeetcodeProblemUrl(i.url) && !planned.has(i.url as string));
    expect(missing.map((i) => i.title)).toEqual([]);
  });

  it('plans a comparison mode and a batch for wave 1 only', () => {
    for (const e of PROBLEM_CATALOG) {
      expect([e.slug, e.comparison !== null, e.batch !== null]).toEqual([e.slug, e.wave === 1, e.wave === 1]);
    }
  });

  it('has no issue with the authored problems, apart from comparison warnings', () => {
    const issues = catalogIssues(PROBLEMS, PROBLEM_CATALOG, ITEMS);
    expect(issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(problemSetIssues(PROBLEMS, ITEMS, PROBLEM_CATALOG).filter((i) => i.severity === 'error')).toEqual([]);
  });
});

describe('leetcodeSlug', () => {
  it('reads the slug of a LeetCode problem URL', () => {
    expect(leetcodeSlug('https://leetcode.com/problems/two-sum/')).toBe('two-sum');
    expect(leetcodeSlug('https://leetcode.com/problems/two-sum')).toBe('two-sum');
  });

  it.each([
    null,
    '',
    'not a url',
    'http://leetcode.com/problems/two-sum/',
    'https://leetcode.com/explore/',
    'https://leetcode.com.example.org/problems/two-sum/',
    'https://example.org/leetcode.com/problems/two-sum/',
    'https://www.kaggle.com/learn/pandas',
  ])('is null for %p', (url) => {
    expect(leetcodeSlug(url)).toBeNull();
    expect(isLeetcodeProblemUrl(url)).toBe(false);
  });
});

describe('catalogIssues', () => {
  const entry = (o: Partial<ProblemCatalogEntry> = {}): ProblemCatalogEntry => ({
    lc: 1, slug: 'two-sum', seedTitle: 'LeetCode 1 — Two Sum', wave: 1, comparison: 'EXACT', batch: '1A', ...o,
  });
  const item = (e: ProblemCatalogEntry, format = 'PROBLEM'): LibraryItemRef => ({ title: e.seedTitle, url: catalogEntryUrl(e), format });
  const problem = (o: Partial<ProblemSeed> = {}) =>
    ({
      slug: 'two-sum', wave: 1, comparison: 'EXACT',
      libraryItem: { title: 'LeetCode 1 — Two Sum', url: 'https://leetcode.com/problems/two-sum/' },
      ...o,
    }) as ProblemSeed;
  const lines = (problems: ProblemSeed[], catalog: ProblemCatalogEntry[], items = catalog.map((e) => item(e))) =>
    catalogIssues(problems, catalog, items).map((i) => `${i.severity} ${i.slug}: ${i.field}: ${i.message}`);

  it('accepts a problem that matches its catalog entry', () => {
    expect(lines([problem()], [entry()])).toEqual([]);
  });

  it('reports an authored LeetCode problem the catalog does not list', () => {
    expect(lines([problem()], [])).toEqual(['error two-sum: libraryItem: LeetCode problem "two-sum" is not in the catalog']);
  });

  it('reports a wave other than the planned one', () => {
    expect(lines([problem({ wave: 2 })], [entry()])).toEqual(['error two-sum: wave: is 2, but the catalog plans wave 1']);
  });

  it('reports a title other than the one in the catalog', () => {
    expect(lines([problem({ libraryItem: { title: 'Two Sum', url: 'https://leetcode.com/problems/two-sum/' } })], [entry()])).toEqual([
      'error two-sum: libraryItem: title "Two Sum" differs from the catalog\'s "LeetCode 1 — Two Sum"',
    ]);
  });

  it('only warns about a comparison mode other than the planned one', () => {
    expect(lines([problem({ comparison: 'ANY_ORDER_OUTER' })], [entry()])).toEqual([
      'warning two-sum: comparison: is ANY_ORDER_OUTER, but the catalog plans EXACT',
    ]);
    expect(lines([problem({ wave: 2, comparison: 'ANY_ORDER_OUTER' })], [entry({ wave: 2, comparison: null, batch: null })])).toEqual([]);
  });

  it('leaves alone a problem with no library item or with an item outside LeetCode', () => {
    expect(lines([problem({ libraryItem: null }), problem({ libraryItem: { title: 'x', url: 'https://example.org/x' } })], [])).toEqual([]);
  });

  it('reports a repeated slug, a repeated number and a wave outside 1..3', () => {
    const second = entry({ lc: 2, slug: 'add-two-numbers', seedTitle: 'LeetCode 2 — Add Two Numbers', wave: 4 as 3 });
    const catalog = [entry(), entry(), second];
    expect(lines([], catalog)).toEqual([
      'error two-sum: catalog[1]: repeats the slug of an earlier catalog entry',
      'error two-sum: catalog[1]: repeats LeetCode number 1',
      'error add-two-numbers: catalog[2].wave: must be 1, 2 or 3, but is 4',
    ]);
  });

  it('reports an entry that is not a PROBLEM item of the library seed', () => {
    const message = 'error two-sum: catalog[0]: "LeetCode 1 — Two Sum" (https://leetcode.com/problems/two-sum/) is not a PROBLEM item of the library seed';
    expect(lines([], [entry()], [])).toEqual([message]);
    expect(lines([], [entry()], [item(entry(), 'VIDEO')])).toEqual([message]);
    expect(lines([], [entry()], [{ ...item(entry()), title: 'Two Sum' }])).toEqual([message]);
  });

  it('reports a comparison mode that does not exist', () => {
    expect(lines([], [entry({ comparison: 'exact' as 'EXACT' })])[0]).toMatch(/^error two-sum: catalog\[0\]\.comparison: "exact" is not a comparison mode/);
  });
});

describe('catalogProgress', () => {
  it('counts authored and planned problems per wave', () => {
    const catalog: ProblemCatalogEntry[] = [
      { lc: 1, slug: 'two-sum', seedTitle: 'a', wave: 1, comparison: 'EXACT', batch: '1A' },
      { lc: 217, slug: 'contains-duplicate', seedTitle: 'b', wave: 1, comparison: 'EXACT', batch: '1A' },
      { lc: 206, slug: 'reverse-linked-list', seedTitle: 'c', wave: 2, comparison: null, batch: null },
    ];
    const authored = [
      { libraryItem: { title: 'a', url: 'https://leetcode.com/problems/two-sum/' } },
      { libraryItem: null },
      { libraryItem: { title: 'c', url: 'https://leetcode.com/problems/reverse-linked-list/' } },
    ] as ProblemSeed[];
    expect(catalogProgress(authored, catalog)).toEqual([
      { wave: 1, authored: 1, planned: 2 },
      { wave: 2, authored: 1, planned: 1 },
      { wave: 3, authored: 0, planned: 0 },
    ]);
  });

  it('matches the versioned catalog', () => {
    expect(catalogProgress(PROBLEMS, PROBLEM_CATALOG).map((w) => w.planned)).toEqual([107, 21, 22]);
  });
});
