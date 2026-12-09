import { COMPARISON_MODES, type ComparisonMode } from '@ics-select/shared';
import type { LibraryItemRef, ProblemIssue, ProblemSeed } from './problem-seed';

/**
 * One LeetCode problem of the library, as planned for authoring. The catalog
 * is versioned next to the problem files and guides the work in batches.
 */
export type ProblemCatalogEntry = {
  /** LeetCode problem number. */
  lc: number;
  /** LeetCode slug: the last segment of the problem URL. */
  slug: string;
  /** Title of the item in the library seed. */
  seedTitle: string;
  /** 1 = plain function, 2 = linked list or binary tree, 3 = everything else. */
  wave: 1 | 2 | 3;
  /** Comparison mode expected for the problem; null while the wave has none planned. */
  comparison: ComparisonMode | null;
  /** Authoring batch within the wave; null while the wave is not split. */
  batch: string | null;
  /** Set for a problem LeetCode serves to subscribers only: not planned and not listed as coming soon. */
  premium?: true;
  /** Something to settle when the problem is authored. */
  note?: string;
};

export const CATALOG_WAVES = [1, 2, 3] as const;

/**
 * True for `https://leetcode.com/problems/...`: the address of a problem page
 * on LeetCode. Any other host, scheme or path is not one.
 */
export function isLeetcodeProblemUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  return parsed.protocol === 'https:' && parsed.hostname === 'leetcode.com' && parsed.pathname.startsWith('/problems/');
}

/** The LeetCode slug of a `https://leetcode.com/problems/<slug>/` URL, or null for any other URL. */
export function leetcodeSlug(url: string | null | undefined): string | null {
  if (!isLeetcodeProblemUrl(url)) return null;
  return /^\/problems\/([^/]+)\/?$/.exec(new URL(url).pathname)?.[1] ?? null;
}

/** The URL of a catalog entry, as the library seed writes it. */
export const catalogEntryUrl = (entry: Pick<ProblemCatalogEntry, 'slug'>): string => `https://leetcode.com/problems/${entry.slug}/`;

/**
 * Issues of the catalog itself and of the authored problems against it:
 * - a catalog slug or number used twice, a wave outside 1..3, an unknown
 *   comparison mode, an entry that is not a PROBLEM item of the library seed;
 * - a LeetCode PROBLEM item of the library seed that the catalog does not list;
 * - an authored problem linked to a LeetCode item that the catalog does not
 *   list, lists as premium, or lists under another title or another wave.
 * A comparison mode other than the planned one is a warning.
 */
export function catalogIssues(
  problems: readonly ProblemSeed[],
  catalog: readonly ProblemCatalogEntry[],
  libraryItems: readonly LibraryItemRef[],
): ProblemIssue[] {
  const issues: ProblemIssue[] = [];
  const push = (slug: string, field: string, message: string, severity: ProblemIssue['severity'] = 'error') =>
    issues.push({ slug, field, message, severity });

  const problemItems = new Set(libraryItems.filter((i) => i.format === 'PROBLEM').map((i) => JSON.stringify([i.title, i.url])));
  const bySlug = new Map<string, ProblemCatalogEntry>();
  const numbers = new Set<number>();
  for (const [i, entry] of catalog.entries()) {
    const at = `catalog[${i}]`;
    if (bySlug.has(entry.slug)) push(entry.slug, at, 'repeats the slug of an earlier catalog entry');
    else bySlug.set(entry.slug, entry);
    if (numbers.has(entry.lc)) push(entry.slug, at, `repeats LeetCode number ${entry.lc}`);
    numbers.add(entry.lc);
    if (!(CATALOG_WAVES as readonly number[]).includes(entry.wave)) {
      push(entry.slug, `${at}.wave`, `must be 1, 2 or 3, but is ${JSON.stringify(entry.wave)}`);
    }
    if (entry.comparison !== null && !(COMPARISON_MODES as readonly string[]).includes(entry.comparison)) {
      push(entry.slug, `${at}.comparison`, `"${entry.comparison}" is not a comparison mode (expected one of ${COMPARISON_MODES.join(', ')})`);
    }
    if (!problemItems.has(JSON.stringify([entry.seedTitle, catalogEntryUrl(entry)]))) {
      push(entry.slug, at, `"${entry.seedTitle}" (${catalogEntryUrl(entry)}) is not a PROBLEM item of the library seed`);
    }
  }

  const listedUrls = new Set(catalog.map(catalogEntryUrl));
  for (const item of libraryItems) {
    if (item.format !== 'PROBLEM' || !isLeetcodeProblemUrl(item.url) || listedUrls.has(item.url)) continue;
    push(leetcodeSlug(item.url) ?? item.url, 'catalog', `library item "${item.title}" (${item.url}) has no catalog entry`);
  }

  for (const p of problems) {
    const slug = leetcodeSlug(p.libraryItem?.url);
    if (!p.libraryItem || slug === null) continue;
    const entry = bySlug.get(slug);
    if (!entry) {
      push(p.slug, 'libraryItem', `LeetCode problem "${slug}" is not in the catalog`);
      continue;
    }
    if (entry.premium) push(p.slug, 'libraryItem', `LeetCode problem "${slug}" is premium in the catalog and is not planned for authoring`);
    if (entry.seedTitle !== p.libraryItem.title) {
      push(p.slug, 'libraryItem', `title "${p.libraryItem.title}" differs from the catalog's "${entry.seedTitle}"`);
    }
    if (entry.wave !== p.wave) push(p.slug, 'wave', `is ${JSON.stringify(p.wave)}, but the catalog plans wave ${entry.wave}`);
    if (entry.comparison !== null && entry.comparison !== p.comparison) {
      push(p.slug, 'comparison', `is ${p.comparison}, but the catalog plans ${entry.comparison}`, 'warning');
    }
  }
  return issues;
}

export type CatalogProgress = {
  /** Per wave, premium entries left out. */
  waves: { wave: number; authored: number; planned: number }[];
  /** Premium entries: in the catalog, not planned. */
  premium: number;
};

/** Per wave: how many planned catalog entries have an authored problem, and how many the catalog plans. */
export function catalogProgress(problems: readonly ProblemSeed[], catalog: readonly ProblemCatalogEntry[]): CatalogProgress {
  const authored = new Set(problems.map((p) => leetcodeSlug(p.libraryItem?.url)).filter((s): s is string => s !== null));
  const waves = CATALOG_WAVES.map((wave) => {
    const planned = catalog.filter((e) => e.wave === wave && !e.premium);
    return { wave, authored: planned.filter((e) => authored.has(e.slug)).length, planned: planned.length };
  });
  return { waves, premium: catalog.filter((e) => e.premium).length };
}

/** `https://leetcode.com/problems/<slug>/` of every premium entry. */
export const premiumUrls = (catalog: readonly ProblemCatalogEntry[]): Set<string> =>
  new Set(catalog.filter((e) => e.premium).map(catalogEntryUrl));

/**
 * A library title split at its `LeetCode <number> — ` prefix. A title of
 * another shape is returned whole, with a null number.
 */
export function splitLeetcodeTitle(title: string): { number: number | null; title: string } {
  const match = /^LeetCode (\d+) — (.+)$/.exec(title);
  return match ? { number: Number(match[1]), title: match[2] as string } : { number: null, title };
}
