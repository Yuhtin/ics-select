import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
import { CASE_TIME_LIMIT_MS, judge, type CaseExecution, type JsonValue } from '@ics-select/shared';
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
      const started = performance.now();
      const out = run(code, p.functionName, args, toDriverConstraints(p));
      const elapsedMs = performance.now() - started;
      return { actual: out.actual, stdout: out.stdout, error: out.error, timedOut: false, elapsedMs, violation: out.violation };
    });

  it('the official solution is accepted on every example and battery case', () => {
    const judgement = judge(cases, execute(p.solutionCode), p.comparison);
    expect(judgement.cases.find((c) => c.status !== 'PASSED')).toBeUndefined();
    expect(judgement).toMatchObject({ verdict: 'ACCEPTED', passed: cases.length });
    // Far inside the per-case limit, including the largest input.
    const slowest = Math.max(...judgement.cases.map((c) => c.elapsedMs));
    expect(slowest).toBeLessThan(CASE_TIME_LIMIT_MS / 4);
  });

  it('the starter code is not accepted', () => {
    expect(judge(cases, execute(p.starterCode), p.comparison).verdict).not.toBe('ACCEPTED');
  });
});

describe('product-of-array-except-self: no division', () => {
  const p = PROBLEMS.find((x) => x.slug === 'product-of-array-except-self')!;
  const attempt = (body: string, preamble = '') =>
    run(`${preamble}def product_except_self(nums):\n${body}\n`, p.functionName, [[1, 2, 3, 4]], toDriverConstraints(p));

  it.each([
    ['the // operator', '    total = 1\n    for x in nums:\n        total *= x\n    return [total // x for x in nums]', 'This problem does not allow the / and // operators. (line 5)'],
    ['the / operator', '    total = 24\n    return [int(total / x) for x in nums]', 'This problem does not allow the / and // operators. (line 3)'],
    ['divmod', '    return [divmod(24, x)[0] for x in nums]', 'This problem does not allow division functions such as divmod(). (line 2)'],
    ['the operator module', '    import operator\n    return [operator.floordiv(24, x) for x in nums]', 'This problem does not allow the operator module. (line 2)'],
    ['a division method', '    return [(24).__floordiv__(x) for x in nums]', 'This problem does not allow calling the division methods directly. (line 2)'],
    ['eval', '    return [eval("24 // x") for x in nums]', 'This problem does not allow eval(), exec() or __import__(). (line 2)'],
    ['a negative power', '    return [round(24 * x ** -1) for x in nums]', 'This problem does not allow exponentiation. (line 2)'],
    ['pow()', '    return [round(24 * pow(x, -1)) for x in nums]', 'This problem does not allow exponentiation. (line 2)'],
  ])('a solution using %s is refused with the rule message', (_label, body, message) => {
    expect(attempt(body)).toMatchObject({ ok: false, error: null, violation: message });
  });

  it.each(['from fractions import Fraction', 'import fractions', 'from decimal import Decimal'])('"%s" is refused', (statement) => {
    expect(attempt('    return nums', `${statement}\n`).violation).toBe(
      'This problem does not allow the fractions and decimal modules. (line 1)',
    );
  });

  it('compiling a regular expression is not a forbidden call', () => {
    const body = '    pattern = re.compile("x")\n    return [24, 12, 8, 6]';
    expect(attempt(body, 'import re\n')).toMatchObject({ ok: true, violation: null, actual: [24, 12, 8, 6] });
  });

  it('the generated case has the largest allowed input and small products', () => {
    const large = p.battery[p.battery.length - 1];
    const nums = large.args[0] as number[];
    const expected = large.expected as number[];
    expect(nums).toHaveLength(100_000);
    expect(expected).toHaveLength(100_000);
    expect(Math.max(...expected.map(Math.abs))).toBeLessThanOrEqual(4);
    expect(expected.every(Number.isInteger)).toBe(true);
  });
});
