import { describe, expect, it } from 'vitest';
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
  ])('reports a result whose actual is %s as a failed case', (_label, actual) => {
    expect(readSandboxMessage(result({ actual }))).toEqual(
      result({ ok: false, actual: null, error: UNUSABLE_RETURN_VALUE }),
    );
  });

  it('keeps the reported error of a result that already failed', () => {
    expect(readSandboxMessage(result({ ok: false, actual: new Date(0), error: 'ValueError: boom' }))).toEqual(
      result({ ok: false, actual: null, error: 'ValueError: boom' }),
    );
  });

  it('accepts a value at the nesting limit', () => {
    const message = result({ actual: nested(RETURN_VALUE_BOUNDS.maxDepth) });
    expect(readSandboxMessage(message)).toBe(message);
  });
});
