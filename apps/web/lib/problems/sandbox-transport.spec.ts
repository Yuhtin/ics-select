import { describe, expect, it } from 'vitest';
import { CASE_OUTPUT_MAX_LENGTH } from '@ics-select/shared';
import { RETURN_VALUE_BOUNDS, UNUSABLE_RETURN_VALUE, readSandboxMessage } from './sandbox-transport';

const result = (extra: Record<string, unknown> = {}) => ({
  type: 'result', id: 1, ok: true, actual: [0, 1], error: null, stdout: '', elapsedMs: 1.5, fatal: false, ...extra,
});
const nested = (depth: number): unknown => (depth === 0 ? 1 : [nested(depth - 1)]);

describe('readSandboxMessage', () => {
  it('passes protocol messages through unchanged', () => {
    expect(readSandboxMessage({ type: 'ready' })).toEqual({ type: 'ready' });
    expect(readSandboxMessage({ type: 'init-error', message: 'x' })).toEqual({ type: 'init-error', message: 'x' });
    expect(readSandboxMessage({ type: 'worker-error', message: 'x' })).toEqual({ type: 'worker-error', message: 'x' });
    const message = result({ actual: { a: [1, 'b', null, true] } });
    expect(readSandboxMessage(message)).toBe(message);
  });

  it.each([
    ['null', null],
    ['a string', 'ready'],
    ['an unknown type', { type: 'other' }],
    ['an error without a message', { type: 'init-error' }],
    ['a result without an id', result({ id: undefined })],
    ['a result with a non-boolean ok', result({ ok: 'yes' })],
    ['a result with a non-string stdout', result({ stdout: 1 })],
    ['a result with a non-numeric time', result({ elapsedMs: '1' })],
  ])('drops %s', (_label, value) => {
    expect(readSandboxMessage(value)).toBeNull();
  });

  it.each([
    ['a missing value', undefined],
    ['a non-finite number', Number.NaN],
    ['a Date', new Date(0)],
    ['a Map', new Map([['a', 1]])],
    ['a function', () => 1],
    ['a value nested past the limit', nested(RETURN_VALUE_BOUNDS.maxDepth + 1)],
    ['a value larger than the limit', 'x'.repeat(RETURN_VALUE_BOUNDS.maxSize + 1)],
  ])('delivers a result whose actual is %s without the value, marked unreadable', (_label, actual) => {
    expect(readSandboxMessage(result({ actual }))).toEqual(
      result({ ok: false, actual: null, error: UNUSABLE_RETURN_VALUE, unreadable: true }),
    );
  });

  it('only the reader decides that a value is unreadable', () => {
    expect(readSandboxMessage(result({ unreadable: true }))).toEqual(result({ unreadable: false }));
  });

  it('accepts a result that carries a constraint violation', () => {
    const message = result({ ok: false, actual: null, violation: 'No division.' });
    expect(readSandboxMessage(message)).toBe(message);
    expect(readSandboxMessage(result({ violation: null }))).toMatchObject({ violation: null });
    expect(readSandboxMessage(result({ violation: 7 }))).toBeNull();
  });

  it('accepts a list of 100,000 numbers', () => {
    const message = result({ actual: Array.from({ length: 100_000 }, (_, i) => -30 + (i % 61)) });
    expect(readSandboxMessage(message)).toBe(message);
  });

  it('keeps the reported error of a result that already failed', () => {
    expect(readSandboxMessage(result({ ok: false, actual: new Date(0), error: 'ValueError: boom' }))).toEqual(
      result({ ok: false, actual: null, error: 'ValueError: boom', unreadable: false }),
    );
  });

  it('accepts a result with its error stream, truncation marks, error line and calls', () => {
    const message = result({
      ok: false, actual: null, error: 'ValueError: boom (line 2)', stderr: 'warn\n', stdoutTruncated: true,
      stderrTruncated: false, line: 2, trace: [{ line: 5, name: 'f' }, { line: 2, name: 'helper' }],
    });
    expect(readSandboxMessage(message)).toBe(message);
    expect(readSandboxMessage(result({ line: null, trace: [] }))).toMatchObject({ line: null, trace: [] });
  });

  it.each([
    ['a non-string stderr', { stderr: 1 }],
    ['a non-boolean truncation mark', { stdoutTruncated: 'yes' }],
    ['a line that is not a positive integer', { line: 0 }],
    ['a fractional line', { line: 1.5 }],
    ['calls that are not a list', { trace: 'f' }],
    ['a call without a name', { trace: [{ line: 1 }] }],
    ['a call with an invalid line', { trace: [{ line: -1, name: 'f' }] }],
    ['more calls than a result may list', { trace: Array.from({ length: 51 }, () => ({ line: 1, name: 'f' })) }],
  ])('drops a result with %s', (_label, extra) => {
    expect(readSandboxMessage(result(extra))).toBeNull();
  });

  it('cuts an output stream longer than a case keeps and marks it', () => {
    const long = 'x'.repeat(CASE_OUTPUT_MAX_LENGTH + 10);
    expect(readSandboxMessage(result({ stdout: long }))).toEqual(
      result({ stdout: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH), stderr: '', stdoutTruncated: true, stderrTruncated: false }),
    );
    expect(readSandboxMessage(result({ stderr: long, stdoutTruncated: true }))).toMatchObject({
      stdout: '', stderr: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH), stdoutTruncated: true, stderrTruncated: true,
    });
    const exact = result({ stdout: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH) });
    expect(readSandboxMessage(exact)).toBe(exact);
  });

  it('accepts a value at the nesting limit', () => {
    const message = result({ actual: nested(RETURN_VALUE_BOUNDS.maxDepth) });
    expect(readSandboxMessage(message)).toBe(message);
  });
});
