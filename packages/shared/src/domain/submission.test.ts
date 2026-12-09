import { describe, expect, it } from 'vitest';
import { judge, type CaseExecution } from './judge';
import {
  SUBMISSION_ACTUAL_BOUNDS,
  SUBMISSION_CODE_MAX_LENGTH,
  SUBMISSION_ERROR_MAX_LENGTH,
  SubmissionInputSchema,
  buildSubmissionInput,
} from './submission';

const ok = (actual: unknown, o: Partial<CaseExecution> = {}): CaseExecution => ({
  actual: actual as CaseExecution['actual'], stdout: '', error: null, timedOut: false, elapsedMs: 3, ...o,
});
const CASES = [{ expected: [0, 1] }, { expected: [1, 2] }, { expected: [0, 1] }];
const CODE = 'def two_sum(nums, target):\n    return []\n';

const accepted = { language: 'python', code: CODE, verdict: 'ACCEPTED', passed: 3, total: 3, failedCase: null, elapsedMs: 9 };
const wrong = {
  language: 'python', code: CODE, verdict: 'WRONG_ANSWER', passed: 1, total: 3, elapsedMs: 6,
  failedCase: { index: 1, actual: [0, 1], actualOmitted: false, error: null },
};
const runtime = {
  ...wrong, verdict: 'RUNTIME_ERROR',
  failedCase: { index: 1, actual: null, actualOmitted: false, error: 'ValueError: boom (line 2)' },
};
const timeLimit = {
  ...wrong, verdict: 'TIME_LIMIT_EXCEEDED', elapsedMs: 10_003,
  failedCase: { index: 1, actual: null, actualOmitted: false, error: null },
};
const constraint = {
  ...wrong, verdict: 'CONSTRAINT_VIOLATED',
  failedCase: { index: 1, actual: null, actualOmitted: false, error: 'used a forbidden call' },
};
const valid = (input: unknown) => SubmissionInputSchema.safeParse(input).success;

describe('buildSubmissionInput', () => {
  it('an accepted judgement has every case passed and no failing case', () => {
    const judgement = judge(CASES, [ok([0, 1]), ok([1, 2]), ok([0, 1])], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement)).toEqual(accepted);
  });

  it('a wrong answer reports the first failing case and its output', () => {
    const judgement = judge(CASES, [ok([0, 1]), ok([0, 1])], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement)).toEqual(wrong);
  });

  it('a runtime error reports the message and no output', () => {
    const judgement = judge(CASES, [ok([0, 1]), ok(null, { error: 'ValueError: boom (line 2)' })], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement)).toEqual(runtime);
  });

  it('a time limit reports neither output nor message', () => {
    const judgement = judge(CASES, [ok([0, 1]), ok(null, { timedOut: true, elapsedMs: 10_000 })], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement)).toEqual(timeLimit);
  });

  it('a missing execution is a runtime error with the judge message', () => {
    const input = buildSubmissionInput(CODE, 'python', judge(CASES, [], 'EXACT'));
    expect(input).toMatchObject({ verdict: 'RUNTIME_ERROR', passed: 0, failedCase: { index: 0 } });
    expect(input.failedCase?.error).toBe('No result was returned for this case.');
  });

  it('leaves out an output larger than the stored limit', () => {
    const big = 'x'.repeat(SUBMISSION_ACTUAL_BOUNDS.maxSize + 1);
    const input = buildSubmissionInput(CODE, 'python', judge(CASES, [ok(big)], 'EXACT'));
    expect(input.failedCase).toEqual({ index: 0, actual: null, actualOmitted: true, error: null });
  });

  it('cuts a long error message to the stored limit', () => {
    const judgement = judge(CASES, [ok(null, { error: 'e'.repeat(SUBMISSION_ERROR_MAX_LENGTH + 500) })], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement).failedCase?.error).toHaveLength(SUBMISSION_ERROR_MAX_LENGTH);
  });

  it('rounds the summed time to an integer', () => {
    const judgement = judge(CASES, [ok([0, 1], { elapsedMs: 1.4 }), ok([1, 2], { elapsedMs: 1.4 }), ok([0, 1], { elapsedMs: 1.4 })], 'EXACT');
    expect(buildSubmissionInput(CODE, 'python', judgement).elapsedMs).toBe(4);
  });

  it('always produces a body the schema accepts', () => {
    const big = 'x'.repeat(SUBMISSION_ACTUAL_BOUNDS.maxSize + 1);
    const runs: CaseExecution[][] = [
      [ok([0, 1]), ok([1, 2]), ok([0, 1])],
      [ok([0, 1]), ok([0, 1])],
      [ok(big)],
      [ok(null, { error: 'e'.repeat(SUBMISSION_ERROR_MAX_LENGTH * 2) })],
      [ok([0, 1]), ok([1, 2]), ok(null, { timedOut: true, elapsedMs: 10_000 })],
      [],
    ];
    for (const executions of runs) {
      const input = buildSubmissionInput(CODE, 'python', judge(CASES, executions, 'EXACT'));
      expect(SubmissionInputSchema.safeParse(input)).toMatchObject({ success: true });
    }
  });
});

describe('SubmissionInputSchema', () => {
  it.each([
    ['accepted', accepted],
    ['wrong answer', wrong],
    ['runtime error', runtime],
    ['time limit', timeLimit],
    ['constraint violated', constraint],
    ['wrong answer with the output left out', { ...wrong, failedCase: { index: 1, actual: null, actualOmitted: true, error: null } }],
    ['wrong answer whose output is null', { ...wrong, failedCase: { index: 1, actual: null, actualOmitted: false, error: null } }],
  ])('accepts %s', (_label, input) => {
    expect(valid(input)).toBe(true);
  });

  it.each([
    ['a verdict outside the enum', { ...accepted, verdict: 'PASSED' }],
    ['an unknown language', { ...accepted, language: 'ruby' }],
    ['empty code', { ...accepted, code: '' }],
    ['code above the limit', { ...accepted, code: 'x'.repeat(SUBMISSION_CODE_MAX_LENGTH + 1) }],
    ['a negative passed count', { ...wrong, passed: -1 }],
    ['a fractional count', { ...accepted, passed: 2.5 }],
    ['passed above total', { ...accepted, passed: 4 }],
    ['zero total', { ...accepted, passed: 0, total: 0 }],
    ['accepted without every case passed', { ...accepted, passed: 2 }],
    ['accepted with a failing case', { ...accepted, failedCase: wrong.failedCase }],
    ['a failure with every case passed', { ...wrong, passed: 3, failedCase: { ...wrong.failedCase, index: 3 } }],
    ['a failure without its failing case', { ...wrong, failedCase: null }],
    ['a failing case that is not the first unpassed one', { ...wrong, failedCase: { ...wrong.failedCase, index: 2 } }],
    ['a runtime error without a message', { ...runtime, failedCase: { ...runtime.failedCase, error: null } }],
    ['a constraint violation without a message', { ...constraint, failedCase: { ...constraint.failedCase, error: null } }],
    ['a constraint violation with an output', { ...constraint, failedCase: { ...constraint.failedCase, actual: [1] } }],
    ['a wrong answer with a message', { ...wrong, failedCase: { ...wrong.failedCase, error: 'x' } }],
    ['a time limit with an output', { ...timeLimit, failedCase: { ...timeLimit.failedCase, actual: [1] } }],
    ['an omitted output that is present', { ...wrong, failedCase: { ...wrong.failedCase, actualOmitted: true } }],
    ['an output above the stored limit', { ...wrong, failedCase: { ...wrong.failedCase, actual: 'x'.repeat(SUBMISSION_ACTUAL_BOUNDS.maxSize + 1) } }],
    ['a missing output field', { ...wrong, failedCase: { index: 1, actualOmitted: false, error: null } }],
    ['an error message above the limit', { ...runtime, failedCase: { ...runtime.failedCase, error: 'e'.repeat(SUBMISSION_ERROR_MAX_LENGTH + 1) } }],
    ['a negative time', { ...accepted, elapsedMs: -1 }],
    ['a time above the limit of the executed cases', { ...wrong, elapsedMs: 20_001 }],
    ['an unknown field', { ...accepted, verified: true }],
    ['an unknown field in the failing case', { ...wrong, failedCase: { ...wrong.failedCase, expected: [9] } }],
    ['a missing field', { language: 'python', code: CODE }],
    ['a non-object', 'ACCEPTED'],
  ])('rejects %s', (_label, input) => {
    expect(valid(input)).toBe(false);
  });
});
