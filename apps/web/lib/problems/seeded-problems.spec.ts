import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
import { CASE_TIME_LIMIT_MS, isBoundedJson, judge, type CaseExecution, type JsonValue } from '@ics-select/shared';
import { installDriver } from '../../public/workers/python-driver.mjs';
// The authored problems, exactly as the seed script writes them.
import { PROBLEMS } from '../../../api/scripts/problems';
import { toDriverConstraints } from './pyodide-runner';
import { RETURN_VALUE_BOUNDS, readSandboxMessage, type DriverConstraints } from './sandbox-transport';

type Problem = (typeof PROBLEMS)[number];
type Outcome = { ok: boolean; actual: unknown; error: string | null; violation: string | null; stdout: string };
let run: (code: string, functionName: string, args: unknown[], constraints: DriverConstraints | null) => Outcome;

// Official solutions run in CPython (Pyodide under node) through the real
// driver, under the problem's own constraints.
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }));
}, 60_000);

const execute = (code: string, problem: Problem, args: JsonValue[]): CaseExecution => {
  const started = performance.now();
  const out = run(code, problem.functionName, args, toDriverConstraints(problem));
  return {
    actual: out.actual as JsonValue,
    stdout: out.stdout,
    error: out.error,
    timedOut: false,
    elapsedMs: performance.now() - started,
    violation: out.violation,
  };
};

describe.each(PROBLEMS.map((p) => [p.slug, p] as const))('seeded problem %s', (_slug, problem) => {
  const cases = [...problem.examples, ...problem.battery];

  it('every expected output fits the returned-value bounds with margin', () => {
    // Half the size and half the depth: a correct answer is never near the limit.
    const margin = { maxDepth: RETURN_VALUE_BOUNDS.maxDepth / 2, maxSize: RETURN_VALUE_BOUNDS.maxSize / 2 };
    for (const [index, c] of cases.entries()) {
      expect(isBoundedJson(c.expected, margin), `case ${index + 1}`).toBe(true);
      const message = { type: 'result', id: 1, ok: true, actual: c.expected, error: null, stdout: '', elapsedMs: 1, fatal: false };
      expect(readSandboxMessage(message), `case ${index + 1}`).toBe(message);
    }
  });
  const solve = () => cases.map((c) => execute(problem.solutionCode, problem, c.args));

  it('the official solution is Accepted on its own examples and battery', () => {
    const judgement = judge(cases, solve(), problem.comparison);
    expect(judgement.cases.find((c) => c.status !== 'PASSED')).toBeUndefined();
    expect(judgement).toMatchObject({ verdict: 'ACCEPTED', passed: cases.length, total: cases.length });
    // Every case, including the largest input, runs far inside the per-case limit.
    expect(Math.max(...judgement.cases.map((c) => c.elapsedMs))).toBeLessThan(CASE_TIME_LIMIT_MS / 4);
  });

  it('every expected output is what the official solution returns', () => {
    expect(solve().map((e) => e.actual)).toEqual(cases.map((c) => c.expected));
  });

  it('the starter code is not Accepted', () => {
    const executions = cases.map((c) => execute(problem.starterCode, problem, c.args));
    expect(judge(cases, executions, problem.comparison).verdict).not.toBe('ACCEPTED');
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
