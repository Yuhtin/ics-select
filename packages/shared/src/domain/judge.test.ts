import { describe, expect, it } from 'vitest';
import { judge, judgeCase, outputsMatch, type CaseExecution } from './judge';

const ok = (actual: unknown, o: Partial<CaseExecution> = {}): CaseExecution => ({
  actual: actual as CaseExecution['actual'], stdout: '', error: null, timedOut: false, elapsedMs: 1, ...o,
});
const failed = (error: string): CaseExecution => ok(null, { error });
const timedOut = (): CaseExecution => ok(null, { timedOut: true, elapsedMs: 10_000 });
const cases = (...expected: unknown[]) => expected.map((e) => ({ expected: e as CaseExecution['actual'] }));

describe('outputsMatch (EXACT)', () => {
  it.each([
    [[0, 1], [0, 1]],
    [[[1, 2], [3]], [[1, 2], [3]]],
    ['abc', 'abc'],
    [true, true],
    [null, null],
    [{ a: 1, b: [2] }, { b: [2], a: 1 }],
    [[], []],
  ])('%j matches %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'EXACT')).toBe(true);
  });

  it.each([
    [[0, 1], [1, 0]],
    [[0, 1], [0, 1, 2]],
    [1, '1'],
    [1, true],
    [0, false],
    [0, null],
    [[], null],
    [[], {}],
    [{ a: 1 }, { a: 1, b: 2 }],
    [[[1, 2]], [[2, 1]]],
    ['abc', 'abd'],
  ])('%j does not match %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'EXACT')).toBe(false);
  });
});

describe('judgeCase', () => {
  it.each([
    ['PASSED', ok([0, 1])],
    ['WRONG_ANSWER', ok([1, 0])],
    ['RUNTIME_ERROR', failed('ValueError: x')],
    ['TIME_LIMIT_EXCEEDED', timedOut()],
    ['RUNTIME_ERROR', undefined],
  ] as const)('is %s', (status, execution) => {
    expect(judgeCase([0, 1], execution, 'EXACT')).toBe(status);
  });
});

describe('judge', () => {
  it('is ACCEPTED when every case matches', () => {
    const j = judge(cases([0, 1], [1, 2]), [ok([0, 1]), ok([1, 2])], 'EXACT');
    expect(j.verdict).toBe('ACCEPTED');
    expect(j).toMatchObject({ passed: 2, total: 2, failedIndex: null });
    expect(j.cases.map((c) => c.status)).toEqual(['PASSED', 'PASSED']);
  });

  it('is WRONG_ANSWER at the first mismatch and keeps the obtained output', () => {
    const j = judge(cases([0, 1], [1, 2], [0, 3]), [ok([0, 1]), ok([2, 1]), ok([0, 3])], 'EXACT');
    expect(j.verdict).toBe('WRONG_ANSWER');
    expect(j).toMatchObject({ passed: 1, total: 3, failedIndex: 1 });
    expect(j.cases[1]).toMatchObject({ status: 'WRONG_ANSWER', actual: [2, 1] });
  });

  it('stops at the first failure: later cases are NOT_RUN even if they were executed', () => {
    const j = judge(cases(1, 2, 3), [ok(0), ok(2), ok(3)], 'EXACT');
    expect(j.cases.map((c) => c.status)).toEqual(['WRONG_ANSWER', 'NOT_RUN', 'NOT_RUN']);
    expect(j.passed).toBe(0);
  });

  it('is RUNTIME_ERROR with the interpreter message', () => {
    const j = judge(cases(1, 2), [ok(1), failed('ZeroDivisionError: division by zero')], 'EXACT');
    expect(j.verdict).toBe('RUNTIME_ERROR');
    expect(j.cases[1]).toMatchObject({ status: 'RUNTIME_ERROR', error: 'ZeroDivisionError: division by zero' });
    expect(j.failedIndex).toBe(1);
  });

  it('is TIME_LIMIT_EXCEEDED when a case timed out, even with no later executions', () => {
    const j = judge(cases(1, 2, 3), [ok(1), timedOut()], 'EXACT');
    expect(j.verdict).toBe('TIME_LIMIT_EXCEEDED');
    expect(j.cases.map((c) => c.status)).toEqual(['PASSED', 'TIME_LIMIT_EXCEEDED', 'NOT_RUN']);
    expect(j.passed).toBe(1);
  });

  it('timeout wins over an error reported on the same case', () => {
    const j = judge(cases(1), [ok(null, { timedOut: true, error: 'terminated' })], 'EXACT');
    expect(j.verdict).toBe('TIME_LIMIT_EXCEEDED');
  });

  it('a missing execution before any failure is a RUNTIME_ERROR', () => {
    const j = judge(cases(1, 2), [ok(1)], 'EXACT');
    expect(j.verdict).toBe('RUNTIME_ERROR');
    expect(j.cases[1].status).toBe('RUNTIME_ERROR');
    expect(j.cases[1].error).toMatch(/no result/i);
  });

  it('carries stdout and elapsed time through', () => {
    const j = judge(cases(1), [ok(1, { stdout: 'hi\n', elapsedMs: 7 })], 'EXACT');
    expect(j.cases[0]).toMatchObject({ stdout: 'hi\n', elapsedMs: 7 });
  });

  it('no cases is ACCEPTED with zero totals', () => {
    expect(judge([], [], 'EXACT')).toMatchObject({ verdict: 'ACCEPTED', passed: 0, total: 0 });
  });
});
