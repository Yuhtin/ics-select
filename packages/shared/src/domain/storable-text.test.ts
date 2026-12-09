import { describe, expect, it } from 'vitest';
import { isStorableJson, isStorableText, toStorableJson, toStorableText } from './storable-text';

const HIGH = '\ud83d';
const LOW = '\ude00';

describe('isStorableText / toStorableText', () => {
  it.each(['', 'abc', 'ação', '😀', `a${HIGH}${LOW}b`, '�', '\n\t'])('keeps %j', (text) => {
    expect(isStorableText(text)).toBe(true);
    expect(toStorableText(text)).toBe(text);
  });

  it.each([
    ['U+0000', 'a\u0000b', 'a�b'],
    ['a high surrogate at the end', `a${HIGH}`, 'a�'],
    ['a high surrogate before a letter', `${HIGH}b`, '�b'],
    ['a low surrogate alone', `a${LOW}b`, 'a�b'],
    ['two high surrogates before a low one', `${HIGH}${HIGH}${LOW}`, `�${HIGH}${LOW}`],
    ['a pair in reverse order', `${LOW}${HIGH}`, '��'],
    ['several at once', `\u0000${LOW}x${HIGH}`, '��x�'],
  ])('replaces %s', (_label, text, expected) => {
    expect(isStorableText(text)).toBe(false);
    const out = toStorableText(text);
    expect(out).toBe(expected);
    expect(out).toHaveLength(text.length);
    expect(isStorableText(out)).toBe(true);
  });
});

describe('isStorableJson / toStorableJson', () => {
  it('accepts and returns equal values without such characters', () => {
    const value = { a: [1, 'x', null, true, { b: '😀' }] };
    expect(isStorableJson(value)).toBe(true);
    expect(toStorableJson(value)).toEqual(value);
  });

  it('finds and replaces them in nested strings and keys', () => {
    const value = { [`k${HIGH}`]: ['ok', { inner: 'a\u0000' }], plain: 1 };
    expect(isStorableJson(value)).toBe(false);
    const out = toStorableJson(value);
    expect(out).toEqual({ 'k�': ['ok', { inner: 'a�' }], plain: 1 });
    expect(isStorableJson(out)).toBe(true);
  });

  it('keeps a key named __proto__ as an own property', () => {
    const value = JSON.parse('{"__proto__": {"a": "x\\u0000"}}');
    const out = toStorableJson(value) as Record<string, unknown>;
    expect(Object.keys(out)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
    expect(JSON.stringify(out)).toBe('{"__proto__":{"a":"x\ufffd"}}');
  });

  it('leaves scalars alone', () => {
    for (const value of [null, true, 0, -1.5]) expect(toStorableJson(value)).toBe(value);
  });
});
