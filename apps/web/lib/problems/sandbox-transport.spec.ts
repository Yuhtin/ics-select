import { describe, expect, it } from 'vitest';
import { CASE_OUTPUT_MAX_LENGTH } from '@ics-select/shared';
import { RETURN_VALUE_BOUNDS, UNUSABLE_RETURN_VALUE, readSandboxMessage, withinOutputLimit } from './sandbox-transport';

const result = (extra: Record<string, unknown> = {}) => ({
  type: 'result', id: 1, ok: true, actual: [0, 1], error: null, stdout: '', elapsedMs: 1.5, fatal: false, ...extra,
});
// What a result that wrote nothing besides stdout and points at no line is read as.
const PLAIN = { stderr: '', stdoutTruncated: false, stderrTruncated: false, outputUnavailable: false, line: null, trace: [] };
/** A result as it is delivered: `extra` over the plain description. */
const read = (extra: Record<string, unknown> = {}) => result({ ...PLAIN, ...extra });
const nested = (depth: number): unknown => (depth === 0 ? 1 : [nested(depth - 1)]);

describe('readSandboxMessage', () => {
  it('passes protocol messages through', () => {
    expect(readSandboxMessage({ type: 'ready' })).toEqual({ type: 'ready' });
    expect(readSandboxMessage({ type: 'init-error', message: 'x' })).toEqual({ type: 'init-error', message: 'x' });
    expect(readSandboxMessage({ type: 'worker-error', message: 'x' })).toEqual({ type: 'worker-error', message: 'x' });
    const message = result({ actual: { a: [1, 'b', null, true] } });
    expect(readSandboxMessage(message)).toEqual(read({ actual: { a: [1, 'b', null, true] } }));
    // The value itself is delivered, not a copy.
    expect((readSandboxMessage(message) as { actual: unknown }).actual).toBe(message.actual);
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
    ['output without an id', { type: 'output', stream: 'stdout', text: 'x' }],
    ['output of an unknown stream', { type: 'output', id: 1, stream: 'log', text: 'x' }],
    ['output that is not text', { type: 'output', id: 1, stream: 'stdout', text: 5 }],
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
      read({ ok: false, actual: null, error: UNUSABLE_RETURN_VALUE, unreadable: true }),
    );
  });

  it('only the reader decides that a value is unreadable', () => {
    expect(readSandboxMessage(result({ unreadable: true }))).toEqual(read({ unreadable: false }));
  });

  it('accepts a result that carries a constraint violation', () => {
    const message = result({ ok: false, actual: null, violation: 'No division.' });
    expect(readSandboxMessage(message)).toEqual(read({ ok: false, actual: null, violation: 'No division.' }));
    expect(readSandboxMessage(result({ violation: null }))).toMatchObject({ violation: null });
    expect(readSandboxMessage(result({ violation: 7 }))).toBeNull();
  });

  it('accepts a list of 100,000 numbers', () => {
    const actual = Array.from({ length: 100_000 }, (_, i) => -30 + (i % 61));
    expect((readSandboxMessage(result({ actual })) as { actual: unknown }).actual).toBe(actual);
  });

  it('keeps the reported error of a result that already failed', () => {
    expect(readSandboxMessage(result({ ok: false, actual: new Date(0), error: 'ValueError: boom' }))).toEqual(
      read({ ok: false, actual: null, error: 'ValueError: boom', unreadable: false }),
    );
  });

  it('accepts a value at the nesting limit', () => {
    const actual = nested(RETURN_VALUE_BOUNDS.maxDepth);
    expect(readSandboxMessage(result({ actual }))).toEqual(read({ actual }));
  });
});

describe('readSandboxMessage: what describes a result', () => {
  it('delivers the error stream, the marks, the error line and the calls', () => {
    const extra = {
      ok: false, actual: null, error: 'ValueError: boom (line 2)', stderr: 'warn\n', stdoutTruncated: true,
      stderrTruncated: false, outputUnavailable: false, line: 2, trace: [{ line: 5, name: 'f' }, { line: 2, name: 'helper' }],
    };
    expect(readSandboxMessage(result(extra))).toEqual(read(extra));
    expect(readSandboxMessage(result({ outputUnavailable: true }))).toEqual(read({ outputUnavailable: true }));
  });

  // A failing case is delivered with its error whatever its description looks like.
  const failing = { ok: false, actual: null, error: 'ValueError: boom' };

  it.each([
    ['a line of zero', { line: 0 }, {}],
    ['a negative line', { line: -3 }, {}],
    ['a fractional line', { line: 1.5 }, {}],
    ['a line that is text', { line: '7' }, {}],
    ['a line past what a number holds exactly', { line: 1e30 }, {}],
    ['an error stream that is not text', { stderr: 1 }, {}],
    ['marks that are not booleans', { stdoutTruncated: 'yes', stderrTruncated: 1, outputUnavailable: 'no' }, {}],
    ['calls that are not a list', { trace: 'f' }, {}],
    ['calls that are not calls', { trace: [null, 5, 'f', [], { name: 'f' }, { line: -1, name: 'f' }, { line: '2', name: 'f' }] }, {}],
    ['a call without a name', { trace: [{ line: 3 }] }, { trace: [{ line: 3, name: '' }] }],
    [
      'usable calls among unusable ones',
      { line: 2, trace: [{ line: 5, name: 'f' }, { line: 0, name: 'x' }, { line: 2, name: 'helper', extra: true }] },
      { line: 2, trace: [{ line: 5, name: 'f' }, { line: 2, name: 'helper' }] },
    ],
    [
      'a call with a name of 201 characters',
      { line: 2, trace: [{ line: 2, name: 'a'.repeat(201) }] },
      { line: 2, trace: [{ line: 2, name: 'a'.repeat(200) }] },
    ],
  ])('a failing result with %s is delivered with its error', (_label, extra, expected) => {
    expect(readSandboxMessage(result({ ...failing, ...extra }))).toEqual(read({ ...failing, ...expected }));
  });

  it('of more calls than a result may list, keeps the ones closest to the error', () => {
    const trace = Array.from({ length: 120 }, (_, i) => ({ line: i + 1, name: `f${i}` }));
    const message = readSandboxMessage(result({ ...failing, trace })) as { trace: unknown[] };
    expect(message.trace).toEqual(trace.slice(-50));
  });

  it('cuts an output stream longer than a case keeps and marks it', () => {
    const long = 'x'.repeat(CASE_OUTPUT_MAX_LENGTH + 10);
    expect(readSandboxMessage(result({ stdout: long }))).toEqual(
      read({ stdout: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH), stdoutTruncated: true }),
    );
    expect(readSandboxMessage(result({ stderr: long, stdoutTruncated: true }))).toEqual(
      read({ stderr: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH), stdoutTruncated: true, stderrTruncated: true }),
    );
    expect(readSandboxMessage(result({ stdout: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH) }))).toEqual(
      read({ stdout: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH) }),
    );
  });

  it('output the driver cut at the limit is delivered as it came, with no further cut', () => {
    // What the driver keeps of "a" + 15,000 two-unit characters.
    const kept = `a${'\u{1F600}'.repeat(9_999)}`;
    expect(kept.length).toBe(CASE_OUTPUT_MAX_LENGTH - 1);
    expect(readSandboxMessage(result({ stdout: kept, stdoutTruncated: true }))).toEqual(read({ stdout: kept, stdoutTruncated: true }));
    const full = '\u{1F600}'.repeat(10_000);
    expect(readSandboxMessage(result({ stdout: full }))).toEqual(read({ stdout: full }));
  });
});

describe('readSandboxMessage: output of a running case', () => {
  it('delivers a piece of a stream', () => {
    expect(readSandboxMessage({ type: 'output', id: 3, stream: 'stderr', text: 'warn\n', other: 1 })).toEqual({
      type: 'output', id: 3, stream: 'stderr', text: 'warn\n', full: false,
    });
  });

  it('delivers the mark of a stream that is full, and only a true one', () => {
    const piece = { type: 'output', id: 3, stream: 'stdout', text: '' };
    expect(readSandboxMessage({ ...piece, full: true })).toEqual({ ...piece, full: true });
    expect(readSandboxMessage({ ...piece, full: 'yes' })).toEqual({ ...piece, full: false });
    expect(readSandboxMessage({ ...piece, full: 1 })).toEqual({ ...piece, full: false });
  });

  it('cuts a piece longer than a stream can be', () => {
    const message = readSandboxMessage({ type: 'output', id: 3, stream: 'stdout', text: 'x'.repeat(CASE_OUTPUT_MAX_LENGTH * 3) });
    expect((message as { text: string }).text).toHaveLength(CASE_OUTPUT_MAX_LENGTH);
    expect((message as { full: boolean }).full).toBe(true);
  });
});

describe('withinOutputLimit', () => {
  it('leaves text within the limit as it is', () => {
    expect(withinOutputLimit('abc', 3)).toEqual({ text: 'abc', cut: false });
    expect(withinOutputLimit('', 3)).toEqual({ text: '', cut: false });
  });

  it('cuts at the limit, counted in UTF-16 code units', () => {
    expect(withinOutputLimit('abcd', 3)).toEqual({ text: 'abc', cut: true });
    expect(withinOutputLimit('x'.repeat(CASE_OUTPUT_MAX_LENGTH + 1)).text).toHaveLength(CASE_OUTPUT_MAX_LENGTH);
  });

  it('never cuts between the two units of one character', () => {
    // "a" and two-unit characters: the limit falls in the middle of one.
    expect(withinOutputLimit('a\u{1F600}\u{1F600}', 4)).toEqual({ text: 'a\u{1F600}', cut: true });
    expect(withinOutputLimit('a\u{1F600}\u{1F600}', 3)).toEqual({ text: 'a\u{1F600}', cut: true });
    expect(withinOutputLimit('a\u{1F600}\u{1F600}', 2)).toEqual({ text: 'a', cut: true });
    const cut = withinOutputLimit(`a${'\u{1F600}'.repeat(15_000)}`);
    expect(cut.text).toBe(`a${'\u{1F600}'.repeat(9_999)}`);
  });
});
