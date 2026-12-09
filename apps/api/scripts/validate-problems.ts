/**
 * Checks every authored problem file without a database and without running
 * Python: the rules of the problems seed, including the link to the library
 * seed and the catalog. Ends with the catalog progress per wave. Exits
 * non-zero when there is an error; warnings do not fail it.
 *
 * Run from repo root:
 *   pnpm --filter @ics-select/api validate:problems
 */
import { PROBLEMS } from './problems';
import { ITEMS } from './seed-library';
import { PROBLEM_CATALOG } from '../src/problems/problem-catalog-data';
import { catalogProgress } from '../src/problems/problem-catalog';
import { problemSetIssues } from '../src/problems/problem-seed';
import { renderCatalogProgress, renderValidationReport } from '../src/problems/problem-validation-report';

const report = renderValidationReport(PROBLEMS, problemSetIssues(PROBLEMS, ITEMS, PROBLEM_CATALOG));
console.log([...report.lines, '', ...renderCatalogProgress(catalogProgress(PROBLEMS, PROBLEM_CATALOG))].join('\n'));
process.exitCode = report.ok ? 0 : 1;
