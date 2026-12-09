import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
import { judge, type CaseExecution, type JsonValue } from '@ics-select/shared';
import { installDriver } from '../../public/workers/python-driver.mjs';
// The authored problems, exactly as the seed script writes them.
import { PROBLEMS } from '../../../api/scripts/problems';

type Outcome = { ok: boolean; actual: unknown; error: string | null; stdout: string };
let run: (code: string, functionName: string, args: unknown[]) => Outcome;

// Official solutions run in CPython (Pyodide under node) through the real driver.
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }));
}, 60_000);

const execute = (code: string, functionName: string, args: JsonValue[]): CaseExecution => {
  const out = run(code, functionName, args);
  return { actual: out.actual as JsonValue, stdout: out.stdout, error: out.error, timedOut: false, elapsedMs: 0 };
};

describe.each(PROBLEMS.map((p) => [p.slug, p] as const))('seeded problem %s', (_slug, problem) => {
  const cases = [...problem.examples, ...problem.battery];
  const solve = () => cases.map((c) => execute(problem.solutionCode, problem.functionName, c.args));

  it('the official solution is Accepted on its own examples and battery', () => {
    const judgement = judge(cases, solve(), problem.comparison);
    expect(judgement.cases.find((c) => c.status !== 'PASSED')).toBeUndefined();
    expect(judgement).toMatchObject({ verdict: 'ACCEPTED', passed: cases.length, total: cases.length });
  });

  it('every expected output is what the official solution returns', () => {
    expect(solve().map((e) => e.actual)).toEqual(cases.map((c) => c.expected));
  });

  it('the starter code is not Accepted', () => {
    const executions = cases.map((c) => execute(problem.starterCode, problem.functionName, c.args));
    expect(judge(cases, executions, problem.comparison).verdict).not.toBe('ACCEPTED');
  });
});
