import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
import { judge, type CaseExecution, type JsonValue } from '@ics-select/shared';
import { PROBLEMS } from '../../../api/scripts/problems';
import { installDriver } from '../../public/workers/python-driver.mjs';
import { toDriverConstraints } from './pyodide-runner';
import type { DriverConstraints } from './sandbox-transport';

type Outcome = { ok: boolean; actual: JsonValue; error: string | null; violation: string | null; stdout: string };
let run: (code: string, functionName: string, args: unknown[], constraints: DriverConstraints | null) => Outcome;

beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }));
}, 60_000);

// Every authored problem, judged the way the page judges it: the official
// solution run by the real driver, under the problem's own constraints.
describe.each(PROBLEMS)('problem content: $slug', (p) => {
  const cases = [...p.examples, ...p.battery];
  const execute = (code: string): CaseExecution[] =>
    cases.map(({ args }) => {
      const out = run(code, p.functionName, args, toDriverConstraints(p));
      return { actual: out.actual, stdout: out.stdout, error: out.error, timedOut: false, elapsedMs: 0, violation: out.violation };
    });

  it('the official solution is accepted on every example and battery case', () => {
    const judgement = judge(cases, execute(p.solutionCode), p.comparison);
    expect(judgement.cases.find((c) => c.status !== 'PASSED')).toBeUndefined();
    expect(judgement).toMatchObject({ verdict: 'ACCEPTED', passed: cases.length });
  });

  it('the starter code is not accepted', () => {
    expect(judge(cases, execute(p.starterCode), p.comparison).verdict).not.toBe('ACCEPTED');
  });
});

describe('product-of-array-except-self: no division', () => {
  const p = PROBLEMS.find((x) => x.slug === 'product-of-array-except-self')!;
  const attempt = (body: string) =>
    run(`def product_except_self(nums):\n${body}\n`, p.functionName, [[1, 2, 3, 4]], toDriverConstraints(p));

  it.each([
    ['the // operator', '    total = 1\n    for x in nums:\n        total *= x\n    return [total // x for x in nums]', 'This problem does not allow the / and // operators. (line 5)'],
    ['the / operator', '    total = 24\n    return [int(total / x) for x in nums]', 'This problem does not allow the / and // operators. (line 3)'],
    ['divmod', '    return [divmod(24, x)[0] for x in nums]', 'This problem does not allow division functions such as divmod(). (line 2)'],
    ['the operator module', '    import operator\n    return [operator.floordiv(24, x) for x in nums]', 'This problem does not allow the operator module. (line 2)'],
    ['a division method', '    return [(24).__floordiv__(x) for x in nums]', 'This problem does not allow calling the division methods directly. (line 2)'],
    ['eval', '    return [eval("24 // x") for x in nums]', 'This problem does not allow eval(), exec(), compile() or __import__(). (line 2)'],
  ])('a solution using %s is refused with the rule message', (_label, body, message) => {
    expect(attempt(body)).toMatchObject({ ok: false, error: null, violation: message });
  });
});
