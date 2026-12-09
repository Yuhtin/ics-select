/**
 * Checks every authored problem file without a database and without running
 * Python: the rules of the problems seed, including the link to the library
 * seed. Exits non-zero when there is an error; warnings do not fail it.
 *
 * Run from repo root:
 *   pnpm --filter @ics-select/api validate:problems
 */
import { PROBLEMS } from './problems';
import { ITEMS } from './seed-library';
import { problemSetIssues } from '../src/problems/problem-seed';
import { renderValidationReport } from '../src/problems/problem-validation-report';

const report = renderValidationReport(PROBLEMS, problemSetIssues(PROBLEMS, ITEMS));
console.log(report.lines.join('\n'));
process.exitCode = report.ok ? 0 : 1;
