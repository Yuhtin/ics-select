import type { ProblemIssue, ProblemSeed } from './problem-seed';
import { renderValidationReport } from './problem-validation-report';

const problem = (slug: string, examples: number, battery: number) =>
  ({ slug, examples: Array(examples).fill({}), battery: Array(battery).fill({}) }) as unknown as ProblemSeed;
const issue = (slug: string, field: string, message: string, severity: ProblemIssue['severity'] = 'error'): ProblemIssue => ({
  slug, field, message, severity,
});

const PROBLEMS = [problem('two-sum', 3, 8), problem('group-anagrams', 2, 12)];

describe('renderValidationReport', () => {
  it('prints one line per problem and passes when nothing is wrong', () => {
    expect(renderValidationReport(PROBLEMS, [])).toEqual({
      ok: true,
      lines: [
        'Validating 2 problems...',
        '  ok   two-sum: 3 examples + 8 battery cases',
        '  ok   group-anagrams: 2 examples + 12 battery cases',
        '',
        'Valid: 2 problems, 0 warnings.',
      ],
    });
  });

  it('fails on an error and lists each one as slug: field: what is wrong', () => {
    const issues = [
      issue('group-anagrams', 'title', 'is empty'),
      issue('group-anagrams', 'battery[3].args', 'has 2 argument(s), params declares 1'),
    ];
    expect(renderValidationReport(PROBLEMS, issues)).toEqual({
      ok: false,
      lines: [
        'Validating 2 problems...',
        '  ok   two-sum: 3 examples + 8 battery cases',
        '  FAIL group-anagrams: 2 examples + 12 battery cases (2 errors)',
        '',
        'Errors (2):',
        '  group-anagrams: title: is empty',
        '  group-anagrams: battery[3].args: has 2 argument(s), params declares 1',
        '',
        'Invalid: 2 errors, 0 warnings.',
      ],
    });
  });

  it('passes with warnings and lists them', () => {
    const issues = [issue('two-sum', 'libraryItem', 'is not declared', 'warning')];
    expect(renderValidationReport(PROBLEMS, issues)).toEqual({
      ok: true,
      lines: [
        'Validating 2 problems...',
        '  ok   two-sum: 3 examples + 8 battery cases (1 warning)',
        '  ok   group-anagrams: 2 examples + 12 battery cases',
        '',
        'Warnings (1):',
        '  two-sum: libraryItem: is not declared',
        '',
        'Valid: 2 problems, 1 warning.',
      ],
    });
  });

  it('lists errors before warnings', () => {
    const issues = [issue('two-sum', 'libraryItem', 'is not declared', 'warning'), issue('two-sum', 'title', 'is empty')];
    const { ok, lines } = renderValidationReport(PROBLEMS, issues);
    expect(ok).toBe(false);
    expect(lines[1]).toBe('  FAIL two-sum: 3 examples + 8 battery cases (1 error, 1 warning)');
    expect(lines.indexOf('Errors (1):')).toBeLessThan(lines.indexOf('Warnings (1):'));
    expect(lines[lines.length - 1]).toBe('Invalid: 1 error, 1 warning.');
  });
});
