import { describe, expect, it } from 'vitest';
import {
  DISPLAY_MAX_LENGTH,
  DISPLAY_MESSAGE_MAX_LENGTH,
  TRUNCATED_MARK,
  displayArgs,
  displayText,
  displayValue,
  formatArgs,
  formatValue,
} from './format';

const params = [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }];

describe('formatValue / formatArgs', () => {
  it.each([
    [null, 'None'],
    [true, 'True'],
    [false, 'False'],
    [-1.5, '-1.5'],
    ['a"b', '"a\\"b"'],
    [[1, [2, 3], []], '[1, [2, 3], []]'],
    [{ a: 1, b: [true, null] }, '{"a": 1, "b": [True, None]}'],
    [{}, '{}'],
  ])('renders %j as a Python literal', (value, text) => {
    expect(formatValue(value)).toBe(text);
  });

  it('names each argument after its param', () => {
    expect(formatArgs(params, [[2, 7], 9])).toBe('nums = [2, 7], target = 9');
    expect(formatArgs(params, [[1], 2, 3])).toBe('nums = [1], target = 2, arg3 = 3');
  });

  it('renders a large value whole', () => {
    const big = Array.from({ length: 5_000 }, (_, i) => i);
    expect(formatValue(big)).toBe(`[${big.join(', ')}]`);
  });
});

describe('displayValue / displayArgs', () => {
  it('leaves a value within the limit as it is', () => {
    expect(displayValue([0, 1])).toBe('[0, 1]');
    expect(displayArgs(params, [[3, 2, 4], 6])).toBe('nums = [3, 2, 4], target = 6');
    const exact = 'x'.repeat(DISPLAY_MAX_LENGTH - 2);
    expect(displayValue(exact)).toBe(`"${exact}"`);
  });

  it('cuts a longer value at the limit and marks it', () => {
    const big = Array.from({ length: 100_000 }, (_, i) => i);
    const text = displayValue(big);
    expect(text).toBe(formatValue(big).slice(0, DISPLAY_MAX_LENGTH) + TRUNCATED_MARK);
    expect(text).toHaveLength(DISPLAY_MAX_LENGTH + TRUNCATED_MARK.length);
  });

  it('cuts long arguments, a long string and a wide object the same way', () => {
    const big = Array.from({ length: 100_000 }, () => 7);
    for (const text of [
      displayArgs(params, [big, 1]),
      displayValue('y'.repeat(50_000)),
      displayValue(Object.fromEntries(big.slice(0, 5_000).map((v, i) => [`k${i}`, v]))),
    ]) {
      expect(text.endsWith(TRUNCATED_MARK)).toBe(true);
      expect(text).toHaveLength(DISPLAY_MAX_LENGTH + TRUNCATED_MARK.length);
    }
  });

  it('stops reading the value once the limit is reached', () => {
    let reads = 0;
    const big = new Proxy(Array.from({ length: 100_000 }, () => 1), {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    displayValue(big, 50);
    expect(reads).toBeLessThan(60);
  });
});

describe('displayText', () => {
  it('keeps a message within the limit and cuts a longer one with the mark', () => {
    expect(displayText('ValueError: boom (line 2)')).toBe('ValueError: boom (line 2)');
    const long = 'e'.repeat(DISPLAY_MESSAGE_MAX_LENGTH + 10);
    expect(displayText(long)).toBe('e'.repeat(DISPLAY_MESSAGE_MAX_LENGTH) + TRUNCATED_MARK);
  });
});
