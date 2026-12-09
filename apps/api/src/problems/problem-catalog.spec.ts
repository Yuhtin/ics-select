import { PROBLEMS } from '../../scripts/problems';
import { PROBLEM_CATALOG } from './problem-catalog-data';
import { ITEMS } from '../../scripts/seed-library';
import {
  catalogEntryUrl,
  catalogIssues,
  catalogProgress,
  isLeetcodeProblemUrl,
  leetcodeSlug,
  premiumUrls,
  splitLeetcodeTitle,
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

  it('has no issue with the authored problems: no error and no warning', () => {
    expect(catalogIssues(PROBLEMS, PROBLEM_CATALOG, ITEMS)).toEqual([]);
    expect(problemSetIssues(PROBLEMS, ITEMS, PROBLEM_CATALOG)).toEqual([]);
  });

  it('marks as premium the seven problems LeetCode serves to subscribers only', () => {
    expect(PROBLEM_CATALOG.filter((e) => e.premium).map((e) => e.lc).sort((a, b) => a - b)).toEqual([252, 253, 261, 269, 271, 286, 323]);
    expect(premiumUrls(PROBLEM_CATALOG).has('https://leetcode.com/problems/meeting-rooms/')).toBe(true);
    expect(premiumUrls(PROBLEM_CATALOG).size).toBe(7);
  });

  it('keeps the problems that need node references or a built cycle in wave 3', () => {
    const wave = (slug: string) => PROBLEM_CATALOG.find((e) => e.slug === slug)?.wave;
    expect(wave('linked-list-cycle')).toBe(3);
    expect(wave('lowest-common-ancestor-of-a-binary-search-tree')).toBe(3);
    expect(wave('median-of-two-sorted-arrays')).toBe(1);
    expect(wave('merge-intervals')).toBe(1);
    expect(PROBLEM_CATALOG.find((e) => e.slug === 'median-of-two-sorted-arrays')?.note).toMatch(/float/);
  });

  it('plans Two Sum with the comparison its statement asks for', () => {
    expect(PROBLEM_CATALOG.find((e) => e.slug === 'two-sum')?.comparison).toBe('EXACT');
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

  it('reports a LeetCode PROBLEM item of the library seed with no catalog entry', () => {
    const items: LibraryItemRef[] = [
      item(entry()),
      { title: 'LeetCode 15 — 3Sum', url: 'https://leetcode.com/problems/3sum/', format: 'PROBLEM' },
      // Not LeetCode problems: left alone.
      { title: 'Pandas', url: 'https://www.kaggle.com/learn/pandas', format: 'PROBLEM' },
      { title: 'A video', url: 'https://leetcode.com/problems/4sum/', format: 'VIDEO' },
    ];
    expect(lines([], [entry()], items)).toEqual([
      'error 3sum: catalog: library item "LeetCode 15 — 3Sum" (https://leetcode.com/problems/3sum/) has no catalog entry',
    ]);
  });

  it('reports an authored problem linked to a premium entry', () => {
    expect(lines([problem()], [entry({ premium: true })])).toEqual([
      'error two-sum: libraryItem: LeetCode problem "two-sum" is premium in the catalog and is not planned for authoring',
    ]);
  });

  it('reports a comparison mode that does not exist', () => {
    expect(lines([], [entry({ comparison: 'exact' as 'EXACT' })])[0]).toMatch(/^error two-sum: catalog\[0\]\.comparison: "exact" is not a comparison mode/);
  });
});

describe('catalogProgress', () => {
  it('counts authored and planned problems per wave, premium entries apart', () => {
    const catalog: ProblemCatalogEntry[] = [
      { lc: 1, slug: 'two-sum', seedTitle: 'a', wave: 1, comparison: 'EXACT', batch: '1A' },
      { lc: 217, slug: 'contains-duplicate', seedTitle: 'b', wave: 1, comparison: 'EXACT', batch: '1A' },
      { lc: 252, slug: 'meeting-rooms', seedTitle: 'd', wave: 1, comparison: 'EXACT', batch: '1A', premium: true },
      { lc: 206, slug: 'reverse-linked-list', seedTitle: 'c', wave: 2, comparison: null, batch: null },
    ];
    const authored = [
      { libraryItem: { title: 'a', url: 'https://leetcode.com/problems/two-sum/' } },
      { libraryItem: null },
      { libraryItem: { title: 'c', url: 'https://leetcode.com/problems/reverse-linked-list/' } },
    ] as ProblemSeed[];
    expect(catalogProgress(authored, catalog)).toEqual({
      waves: [
        { wave: 1, authored: 1, planned: 2 },
        { wave: 2, authored: 1, planned: 1 },
        { wave: 3, authored: 0, planned: 0 },
      ],
      premium: 1,
    });
  });

  it('matches the versioned catalog', () => {
    const progress = catalogProgress(PROBLEMS, PROBLEM_CATALOG);
    expect(progress.waves.map((w) => w.planned)).toEqual([103, 19, 21]);
    expect(progress.premium).toBe(7);
    expect(PROBLEM_CATALOG).toHaveLength(150);
  });
});

describe('splitLeetcodeTitle', () => {
  it('separates the number from the title', () => {
    expect(splitLeetcodeTitle('LeetCode 217 — Contains Duplicate')).toEqual({ number: 217, title: 'Contains Duplicate' });
    expect(splitLeetcodeTitle('LeetCode 50 — Pow(x, n)')).toEqual({ number: 50, title: 'Pow(x, n)' });
  });

  it('returns a title of another shape whole', () => {
    expect(splitLeetcodeTitle('Contains Duplicate')).toEqual({ number: null, title: 'Contains Duplicate' });
    expect(splitLeetcodeTitle('LeetCode 217 — ')).toEqual({ number: null, title: 'LeetCode 217 — ' });
  });
});
