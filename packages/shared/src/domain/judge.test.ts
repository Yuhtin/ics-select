import { describe, expect, it } from 'vitest';
import { findAborted, judge, judgeCase, outputsMatch, parseProblemConstraints, type CaseExecution } from './judge';

const ok = (actual: unknown, o: Partial<CaseExecution> = {}): CaseExecution => ({
  actual: actual as CaseExecution['actual'], stdout: '', error: null, timedOut: false, elapsedMs: 1, ...o,
});
const failed = (error: string): CaseExecution => ok(null, { error });
const timedOut = (): CaseExecution => ok(null, { timedOut: true, elapsedMs: 10_000 });
const violated = (violation: string, o: Partial<CaseExecution> = {}): CaseExecution => ok(null, { violation, ...o });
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

const ALL_MODES = ['EXACT', 'ANY_ORDER_OUTER', 'ANY_ORDER_NESTED'] as const;

describe.each(ALL_MODES)('outputsMatch (%s): rules shared by every mode', (mode) => {
  it.each([
    [2, 2.0],
    [[1, 2.0, 3], [1.0, 2, 3.0]],
    [0, -0],
    [1e3, 1000],
    [[[1.0]], [[1]]],
    [{ a: 1, b: [2] }, { b: [2], a: 1 }],
    [null, null],
    ['', ''],
    [[], []],
    [[[]], [[]]],
    [{}, {}],
  ])('%j matches %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, mode)).toBe(true);
  });

  it.each([
    // A boolean is never a number, and nothing is coerced.
    [1, true],
    [0, false],
    [[1, 0], [true, false]],
    [1, '1'],
    [0, null],
    [false, null],
    ['', null],
    [[], null],
    [[], {}],
    [[], [[]]],
    [[1], 1],
    ['ab', ['a', 'b']],
    [2, 2.5],
    [2, 2.0000001],
    // Missing, extra and duplicated elements.
    [[1, 2, 3], [1, 2]],
    [[1, 2], [1, 2, 3]],
    [[1, 2], [1, 2, 2]],
    [[1, 1, 2], [1, 2, 2]],
    [[1, 1, 2], [1, 2]],
    [[], [0]],
    [[null], []],
    [[[1, 2], [3]], [[1, 2]]],
    [[[1, 2], [3]], [[1, 2], [3], [3]]],
    [[[1, 2], [3]], [[1, 2], [3], []]],
    [[['a', 'b']], [['a', 'b', 'b']]],
    [[['a', 'b', 'b']], [['a', 'a', 'b']]],
    [{ a: 1 }, { a: 1, b: 2 }],
    [{ a: [1, 2] }, { a: [1] }],
    // A string holding the text of a list is still a string.
    [['[1,2]'], [[1, 2]]],
    [['a,b'], ['a', 'b']],
    [['a"', 'b'], ['a', '"b']],
  ])('%j does not match %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, mode)).toBe(false);
    expect(outputsMatch(actual, expected, mode)).toBe(false);
  });

  // NaN and ±Infinity have no JSON form, so a runner never delivers them: the
  // Python driver reports them as an error, and JSON.stringify writes them as
  // null. What the judge can receive in their place is null, and null matches
  // only null.
  it('null matches only null', () => {
    expect(outputsMatch(null, null, mode)).toBe(true);
    expect(outputsMatch([1, null], [1, null], mode)).toBe(true);
    for (const other of [0, false, '', 'null', [], {}, [null]]) {
      expect(outputsMatch(null, other, mode)).toBe(false);
      expect(outputsMatch(other, null, mode)).toBe(false);
    }
  });

  // Handed to the judge directly, such a value matches nothing, itself included.
  it.each([NaN, Infinity, -Infinity, undefined])('%s matches nothing', (value) => {
    expect(outputsMatch(value, value, mode)).toBe(false);
    expect(outputsMatch([1, value], [1, value], mode)).toBe(false);
    expect(outputsMatch({ a: value }, { a: value }, mode)).toBe(false);
    expect(outputsMatch(value, null, mode)).toBe(false);
    expect(outputsMatch(null, value, mode)).toBe(false);
  });
});

describe('outputsMatch (ANY_ORDER_OUTER)', () => {
  it.each([
    [[1, 2, 3], [3, 1, 2]],
    [[1, 1, 2], [1, 2, 1]],
    [[2, 2.0, 1], [1, 2, 2]],
    [['b', 'a'], ['a', 'b']],
    [[[1, 2], [3, 4]], [[3, 4], [1, 2]]],
    [[[1, 2], [1, 2], []], [[], [1, 2], [1, 2]]],
    [[1, 'a', null, true, [1], { k: 1 }], [{ k: 1 }, [1], true, null, 'a', 1]],
    [[1, '1', true], [true, 1, '1']],
    [[10, 9, 1], [1, 9, 10]],
    [[-1, 0, 1], [1, -1, 0]],
  ])('%j matches %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'ANY_ORDER_OUTER')).toBe(true);
    expect(outputsMatch(actual, expected, 'ANY_ORDER_OUTER')).toBe(true);
  });

  it.each([
    // Only the outermost list is unordered.
    [[[1, 2], [3, 4]], [[2, 1], [3, 4]]],
    [[[1, 2], [3, 4]], [[4, 3], [2, 1]]],
    [[[[1], [2]]], [[[2], [1]]]],
    // A list inside an object is not the outermost list.
    [{ a: [1, 2] }, { a: [2, 1] }],
    [[{ a: [1, 2] }], [{ a: [2, 1] }]],
    [[1, 1], [1, true]],
    [[1, '1'], [1, 1]],
  ])('%j does not match %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'ANY_ORDER_OUTER')).toBe(false);
    expect(outputsMatch(actual, expected, 'ANY_ORDER_OUTER')).toBe(false);
  });

  it('a value that is not a list is compared exactly', () => {
    expect(outputsMatch(3, 3, 'ANY_ORDER_OUTER')).toBe(true);
    expect(outputsMatch('ab', 'ba', 'ANY_ORDER_OUTER')).toBe(false);
  });
});

describe('outputsMatch (ANY_ORDER_NESTED)', () => {
  it.each([
    [[1, 2, 3], [3, 1, 2]],
    [[[1, 2], [3, 4]], [[4, 3], [2, 1]]],
    [[['bat'], ['nat', 'tan'], ['ate', 'eat', 'tea']], [['tea', 'ate', 'eat'], ['bat'], ['tan', 'nat']]],
    // Duplicates, inside a group and between groups.
    [[['a', 'a', 'b'], ['c']], [['c'], ['a', 'b', 'a']]],
    [[[1, 2], [2, 1], [3]], [[3], [1, 2], [1, 2]]],
    [[[], [1], []], [[1], [], []]],
    [[['']], [['']]],
    // Every depth is unordered, lists inside objects included.
    [[[[1, 2], [3]], [[4]]], [[[4]], [[3], [2, 1]]]],
    [{ a: [1, 2] }, { a: [2, 1] }],
    [[1, [2, 'a'], null], [null, ['a', 2], 1]],
    [[[1, 2.0]], [[2, 1.0]]],
  ])('%j matches %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'ANY_ORDER_NESTED')).toBe(true);
    expect(outputsMatch(actual, expected, 'ANY_ORDER_NESTED')).toBe(true);
  });

  it.each([
    // Elements may not move between groups.
    [[[1, 2], [3]], [[1], [2, 3]]],
    [[[1, 2], [3]], [[1, 2, 3]]],
    [[[1, 2], [3]], [1, 2, 3]],
    [[['a', 'b'], ['a']], [['a', 'a'], ['b']]],
    [[[1, 1], [2]], [[1], [1, 2]]],
    [[[1, 2], [1, 2]], [[1, 2]]],
    [[[1, 2]], [[1, 2], [2, 1]]],
    [[[1], [true]], [[1], [1]]],
    [[['1'], [1]], [[1], [1]]],
  ])('%j does not match %j', (expected, actual) => {
    expect(outputsMatch(expected, actual, 'ANY_ORDER_NESTED')).toBe(false);
    expect(outputsMatch(actual, expected, 'ANY_ORDER_NESTED')).toBe(false);
  });
});

describe('outputsMatch: long lists', () => {
  it('compares 200k unordered groups well within a second or two', () => {
    const n = 200_000;
    const expected = Array.from({ length: n }, (_, i) => [i % 1000, i]);
    const actual = expected.map((pair) => [...pair].reverse()).reverse();
    const started = Date.now();
    expect(outputsMatch(expected, actual, 'ANY_ORDER_NESTED')).toBe(true);
    actual[n - 1] = [0, -1];
    expect(outputsMatch(expected, actual, 'ANY_ORDER_NESTED')).toBe(false);
    expect(Date.now() - started).toBeLessThan(5_000);
  });
});

describe.each(ALL_MODES)('outputsMatch (%s): extreme shapes', (mode) => {
  const nested = (depth: number) => {
    let value: unknown = [];
    for (let i = 0; i < depth; i++) value = [value];
    return value;
  };

  it('a list nested deeper than the call stack can walk is a Wrong Answer, not a throw', () => {
    const deep = nested(200_000);
    expect(outputsMatch(deep, deep, mode)).toBe(false);
    expect(judgeCase(deep, ok(nested(200_000)), mode)).toBe('WRONG_ANSWER');
    expect(judgeCase([1], ok([deep]), mode)).toBe('WRONG_ANSWER');
    expect(judge(cases([[1]]), [ok([deep])], mode).verdict).toBe('WRONG_ANSWER');
  });

  it('a huge output of the wrong length is rejected without being walked', () => {
    const huge = Array.from({ length: 2_000_000 }, (_, i) => [i, [String(i)]]);
    const started = performance.now();
    expect(outputsMatch([1, 2], huge, mode)).toBe(false);
    expect(outputsMatch(huge, [], mode)).toBe(false);
    expect(outputsMatch(huge, null, mode)).toBe(false);
    expect(outputsMatch(7, huge, mode)).toBe(false);
    expect(performance.now() - started).toBeLessThan(50);
  });
});

describe('judgeCase with an order-free mode', () => {
  it('passes a reordered answer and fails a missing, extra or duplicated element', () => {
    const expected = [['a', 'b'], ['c']];
    expect(judgeCase(expected, ok([['c'], ['b', 'a']]), 'ANY_ORDER_NESTED')).toBe('PASSED');
    expect(judgeCase(expected, ok([['c'], ['b', 'a']]), 'ANY_ORDER_OUTER')).toBe('WRONG_ANSWER');
    expect(judgeCase(expected, ok([['c'], ['a', 'b']]), 'ANY_ORDER_OUTER')).toBe('PASSED');
    for (const mode of ALL_MODES) {
      expect(judgeCase(expected, ok([['a', 'b']]), mode)).toBe('WRONG_ANSWER');
      expect(judgeCase(expected, ok([['a', 'b'], ['c'], ['d']]), mode)).toBe('WRONG_ANSWER');
      expect(judgeCase(expected, ok([['a', 'b'], ['c'], ['c']]), mode)).toBe('WRONG_ANSWER');
      expect(judgeCase(expected, ok(null), mode)).toBe('WRONG_ANSWER');
    }
  });
});

describe('judgeCase', () => {
  it.each([
    ['PASSED', ok([0, 1])],
    ['WRONG_ANSWER', ok([1, 0])],
    ['RUNTIME_ERROR', failed('ValueError: x')],
    ['TIME_LIMIT_EXCEEDED', timedOut()],
    ['CONSTRAINT_VIOLATED', violated('This problem does not allow the / operator.')],
    ['PASSED', ok([0, 1], { violation: null })],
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

  it('is CONSTRAINT_VIOLATED with the rule message when the code breaks a rule before running', () => {
    const message = 'This problem does not allow the / operator. (line 3)';
    const j = judge(cases(1, 2, 3), [violated(message)], 'EXACT');
    expect(j.verdict).toBe('CONSTRAINT_VIOLATED');
    expect(j).toMatchObject({ passed: 0, total: 3, failedIndex: 0 });
    expect(j.cases.map((c) => c.status)).toEqual(['CONSTRAINT_VIOLATED', 'NOT_RUN', 'NOT_RUN']);
    expect(j.cases[0]).toMatchObject({ error: message, actual: null });
  });

  it('is CONSTRAINT_VIOLATED at the case that modified a protected argument, even with the right output', () => {
    const message = "This problem does not allow modifying the argument 'nums'.";
    const j = judge(cases(1, 2, 3), [ok(1), { ...ok(2), violation: message }, ok(3)], 'EXACT');
    expect(j.verdict).toBe('CONSTRAINT_VIOLATED');
    expect(j).toMatchObject({ passed: 1, failedIndex: 1 });
    expect(j.cases.map((c) => c.status)).toEqual(['PASSED', 'CONSTRAINT_VIOLATED', 'NOT_RUN']);
    expect(j.cases[1].error).toBe(message);
  });

  it('a timeout wins over a violation, and a violation wins over an error on the same case', () => {
    expect(judgeCase(1, violated('rule', { timedOut: true }), 'EXACT')).toBe('TIME_LIMIT_EXCEEDED');
    const j = judge(cases(1), [violated('rule', { error: 'ValueError: x' })], 'EXACT');
    expect(j.verdict).toBe('CONSTRAINT_VIOLATED');
    expect(j.cases[0].error).toBe('rule');
  });

  it('a missing execution before any failure is a RUNTIME_ERROR', () => {
    const j = judge(cases(1, 2), [ok(1)], 'EXACT');
    expect(j.verdict).toBe('RUNTIME_ERROR');
    expect(j.cases[1].status).toBe('RUNTIME_ERROR');
    expect(j.cases[1].error).toMatch(/no result/i);
  });

  it('a case stopped by the time limit keeps what it wrote before that', () => {
    const j = judge(cases(1), [ok(null, { timedOut: true, stdout: 'before the loop\n', stderr: 'e', stdoutTruncated: true })], 'EXACT');
    expect(j.cases[0]).toMatchObject({
      status: 'TIME_LIMIT_EXCEEDED', stdout: 'before the loop\n', stderr: 'e', stdoutTruncated: true, error: null,
    });
  });

  it('carries stdout and elapsed time through', () => {
    const j = judge(cases(1), [ok(1, { stdout: 'hi\n', elapsedMs: 7 })], 'EXACT');
    expect(j.cases[0]).toMatchObject({ stdout: 'hi\n', elapsedMs: 7 });
  });

  it('carries the error stream, the truncation marks and where the error points', () => {
    const trace = [{ line: 5, name: 'f' }, { line: 2, name: 'helper' }];
    const failing = ok(null, {
      error: 'ValueError: boom (line 2)', stdout: 'a', stderr: 'warn\n', stdoutTruncated: true, stderrTruncated: true,
      outputUnavailable: true, errorLine: 2, errorTrace: trace,
    });
    expect(judge(cases(1), [failing], 'EXACT').cases[0]).toMatchObject({
      status: 'RUNTIME_ERROR', stdout: 'a', stderr: 'warn\n', stdoutTruncated: true, stderrTruncated: true,
      outputUnavailable: true, errorLine: 2, errorTrace: trace,
    });
  });

  it('a case that wrote nothing and has no error line carries only an empty stdout', () => {
    const quiet = { stderr: '', stdoutTruncated: false, outputUnavailable: false, errorLine: null, errorTrace: [] };
    const [passed] = judge(cases(1), [ok(1, quiet)], 'EXACT').cases;
    expect(passed).toEqual({ index: 0, status: 'PASSED', actual: 1, stdout: '', error: null, elapsedMs: 1 });
  });

  it('judges every case with the mode of the problem', () => {
    const battery = cases([1, 2], [[1], [2, 3]]);
    const reordered = [ok([2, 1]), ok([[3, 2], [1]])];
    expect(judge(battery, reordered, 'ANY_ORDER_NESTED')).toMatchObject({ verdict: 'ACCEPTED', passed: 2 });
    expect(judge(battery, reordered, 'ANY_ORDER_OUTER')).toMatchObject({ verdict: 'WRONG_ANSWER', passed: 1, failedIndex: 1 });
    expect(judge(battery, reordered, 'EXACT')).toMatchObject({ verdict: 'WRONG_ANSWER', passed: 0, failedIndex: 0 });
  });

  it('no cases is ACCEPTED with zero totals', () => {
    expect(judge([], [], 'EXACT')).toMatchObject({ verdict: 'ACCEPTED', passed: 0, total: 0 });
  });
});

describe('parseProblemConstraints', () => {
  const rule = { kind: 'operator', names: ['Div'], message: 'No division.' };

  it.each([
    [{}],
    [{ forbidden: [] }],
    [{ forbidden: [rule], immutableParams: ['nums'] }],
    [{ immutableParams: [] }],
  ])('returns %j as is', (value) => {
    expect(parseProblemConstraints(value)).toBe(value);
  });

  it.each([
    [null],
    [undefined],
    ['rules'],
    [[rule]],
    [{ forbidden: rule }],
    [{ forbidden: [{ ...rule, kind: 'keyword' }] }],
    [{ forbidden: [{ ...rule, names: 'Div' }] }],
    [{ forbidden: [{ ...rule, names: [1] }] }],
    [{ forbidden: [{ kind: 'operator', names: ['Div'] }] }],
    [{ forbidden: [null] }],
    [{ immutableParams: 'nums' }],
    [{ forbidden: [rule], immutableParams: [0] }],
  ])('returns null for %j', (value) => {
    expect(parseProblemConstraints(value)).toBeNull();
  });
});

describe('findAborted', () => {
  const done = (o: Partial<CaseExecution> = {}): CaseExecution => ({
    actual: null, stdout: '', error: null, timedOut: false, elapsedMs: 1, ...o,
  });

  it('is undefined when every case has a result of the code', () => {
    expect(findAborted([])).toBeUndefined();
    expect(findAborted([done(), done({ error: 'ValueError: boom' }), done({ timedOut: true }), done({ violation: 'No.' })])).toBeUndefined();
  });

  it('returns the first case that ended without a result', () => {
    const stopped = done({ error: 'The run was stopped.', aborted: true });
    expect(findAborted([done(), stopped, done({ error: 'later', aborted: true })])).toBe(stopped);
  });
});
