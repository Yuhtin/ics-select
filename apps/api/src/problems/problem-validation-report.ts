import type { CatalogProgress } from './problem-catalog';
import { formatProblemIssue, type ProblemIssue, type ProblemSeed } from './problem-seed';

export type ValidationReport = { lines: string[]; ok: boolean };

/**
 * The closing lines of `seed:problems` about problems that declare a library
 * item the database does not have, and so were written without a link.
 * Empty when every declared item was found.
 */
export function renderUnlinkedSummary(slugs: readonly string[]): string[] {
  if (slugs.length === 0) return [];
  return [
    `${plural(slugs.length, 'problem')} left without a library link because the item is not in the database:`,
    ...slugs.map((slug) => `  ${slug}`),
    'Run seed:library and then seed:problems again to link them.',
  ];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/**
 * The text `validate:problems` prints: one line per problem, then every error
 * and every warning as `<slug>: <field>: <what is wrong>`. `ok` is false when
 * there is at least one error; warnings alone leave it true.
 */
export function renderValidationReport(problems: readonly ProblemSeed[], issues: readonly ProblemIssue[]): ValidationReport {
  const errors = issues.filter((i) => i.severity === 'error');
  const warnings = issues.filter((i) => i.severity === 'warning');
  const count = (list: readonly ProblemIssue[], slug: string) => list.filter((i) => i.slug === slug).length;

  const lines = [`Validating ${plural(problems.length, 'problem')}...`];
  for (const p of problems) {
    const failed = count(errors, p.slug);
    const warned = count(warnings, p.slug);
    const shape = `${plural(p.examples.length, 'example')} + ${plural(p.battery.length, 'battery case')}`;
    const notes = [failed ? plural(failed, 'error') : '', warned ? plural(warned, 'warning') : ''].filter(Boolean);
    lines.push(`  ${failed ? 'FAIL' : 'ok  '} ${p.slug}: ${shape}${notes.length ? ` (${notes.join(', ')})` : ''}`);
  }
  if (errors.length) lines.push('', `Errors (${errors.length}):`, ...errors.map((i) => `  ${formatProblemIssue(i)}`));
  if (warnings.length) lines.push('', `Warnings (${warnings.length}):`, ...warnings.map((i) => `  ${formatProblemIssue(i)}`));
  lines.push(
    '',
    errors.length
      ? `Invalid: ${plural(errors.length, 'error')}, ${plural(warnings.length, 'warning')}.`
      : `Valid: ${plural(problems.length, 'problem')}, ${plural(warnings.length, 'warning')}.`,
  );
  return { lines, ok: errors.length === 0 };
}

/** The closing lines of `validate:problems` about the catalog: authored / planned problems per wave, premium entries apart. */
export function renderCatalogProgress(progress: CatalogProgress): string[] {
  const total = progress.waves.reduce((sum, w) => ({ authored: sum.authored + w.authored, planned: sum.planned + w.planned }), { authored: 0, planned: 0 });
  return [
    'Catalog progress (authored / planned):',
    ...progress.waves.map((w) => `  wave ${w.wave}: ${w.authored} / ${w.planned}`),
    `  total: ${total.authored} / ${total.planned}`,
    `  premium, not planned: ${progress.premium}`,
  ];
}
