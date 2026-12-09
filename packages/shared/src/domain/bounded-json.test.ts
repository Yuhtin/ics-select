import { describe, expect, it } from 'vitest';
import { isBoundedJson } from './bounded-json';

const bounds = { maxDepth: 4, maxSize: 200 };
const nested = (depth: number): unknown => (depth === 0 ? 1 : [nested(depth - 1)]);

describe('isBoundedJson', () => {
  it.each([null, true, false, 0, -1.5, 'abc', [], {}, [0, 1], { a: [1, { b: null }] }, [[1, 2], [3]]])(
    'accepts %j',
    (value) => {
      expect(isBoundedJson(value, bounds)).toBe(true);
    },
  );

  it.each([
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a function', () => 1],
    ['a symbol', Symbol('x')],
    ['a bigint', 10n],
    ['a Date', new Date(0)],
    ['a Map', new Map([['a', 1]])],
    ['a class instance', new (class Box { v = 1; })()],
    ['undefined inside an array', [1, undefined]],
    ['a sparse array', [1, , 3]], // eslint-disable-line no-sparse-arrays
    ['a non-JSON value inside an object', { a: { b: new Set([1]) } }],
  ])('rejects %s', (_label, value) => {
    expect(isBoundedJson(value, bounds)).toBe(false);
  });

  it('accepts a prototype-less object', () => {
    const o = Object.create(null) as Record<string, unknown>;
    o.a = 1;
    expect(isBoundedJson(o, bounds)).toBe(true);
  });

  it('limits nesting depth', () => {
    expect(isBoundedJson(nested(4), bounds)).toBe(true);
    expect(isBoundedJson(nested(5), bounds)).toBe(false);
  });

  it('rejects a value that refers to itself', () => {
    const loop: unknown[] = [];
    loop.push(loop);
    expect(isBoundedJson(loop, { maxDepth: 64, maxSize: 1_000_000 })).toBe(false);
  });

  it('limits the serialized size', () => {
    expect(isBoundedJson('x'.repeat(150), bounds)).toBe(true);
    expect(isBoundedJson('x'.repeat(250), bounds)).toBe(false);
    expect(isBoundedJson(Array.from({ length: 30 }, (_, i) => i), bounds)).toBe(true);
    expect(isBoundedJson(Array.from({ length: 300 }, (_, i) => i), bounds)).toBe(false);
    expect(isBoundedJson({ ['k'.repeat(250)]: 1 }, bounds)).toBe(false);
  });

  it('stops reading a wide object once the budget is spent', () => {
    let reads = 0;
    const wide = new Proxy(Object.fromEntries(Array.from({ length: 5_000 }, (_, i) => [`key${i}`, i])), {
      get(target, key, receiver) {
        if (typeof key === 'string' && key.startsWith('key')) reads += 1;
        return Reflect.get(target, key, receiver);
      },
    });
    expect(isBoundedJson(wide, { maxDepth: 4, maxSize: 100 })).toBe(false);
    expect(reads).toBeLessThan(20);
  });

  it('ignores inherited keys', () => {
    const child = Object.create(null, { own: { value: 1, enumerable: true } }) as Record<string, unknown>;
    expect(isBoundedJson(child, bounds)).toBe(true);
    const plain = { own: 1 };
    expect(isBoundedJson(plain, { maxDepth: 1, maxSize: 2 + 3 + 4 + 1 })).toBe(true);
  });

  it('never underestimates the JSON length', () => {
    const samples = [[1, 2, 3], { a: 'b', c: [true, null] }, 'text', [[], {}], -12.25];
    for (const value of samples) {
      const size = JSON.stringify(value).length;
      expect(isBoundedJson(value, { maxDepth: 8, maxSize: size - 1 })).toBe(false);
    }
  });
});
