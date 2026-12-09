import { describe, expect, it } from 'vitest';
import {
  CUSTOM_CASE_BOUNDS,
  CUSTOM_CASE_MAX_LENGTH,
  CUSTOM_CASE_MESSAGES as MESSAGES,
  MAX_CUSTOM_CASES,
  emptyCustomCase,
  fieldMaxLength,
  isEmptyCustomCase,
  parseCustomCase,
  readCustomCase,
  saveCustomCase,
} from './custom-case';
import {
  CUSTOM_CASE_KEY_PREFIX,
  clearMemberDrafts,
  discardMemberDrafts,
  draftKey,
  readDraft,
  saveDraft,
  scopedKey,
  type DraftScope,
  type DraftStorage,
} from './draft-storage';

const params = [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }];
const one = [{ name: 's', type: 'str' }];
const scope = (o: Partial<DraftScope> = {}): DraftScope => ({ memberId: 'me-1', slug: 'two-sum', language: 'python', ...o });
const keyOf = (sc: DraftScope) => scopedKey(CUSTOM_CASE_KEY_PREFIX, sc);

function memoryStorage(capacity = Infinity) {
  const items = new Map<string, string>();
  const storage: DraftStorage = {
    get length() {
      return items.size;
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (k) => items.get(k) ?? null,
    setItem: (k, v) => {
      if (k.length + v.length > capacity) throw new DOMException('full', 'QuotaExceededError');
      items.set(k, v);
    },
    removeItem: (k) => void items.delete(k),
  };
  return { storage, items };
}

const blocked: DraftStorage = {
  get length(): number {
    throw new Error('blocked');
  },
  key: () => {
    throw new Error('blocked');
  },
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('blocked');
  },
  removeItem: () => {
    throw new Error('blocked');
  },
};

describe('parseCustomCase', () => {
  it('reads one JSON value per parameter, in declared order', () => {
    expect(parseCustomCase(params, ['[2, 7, 11, 15]', '9'])).toEqual({ ok: true, args: [[2, 7, 11, 15], 9] });
    expect(parseCustomCase(params, ['  [ ]\n', ' -3 '])).toEqual({ ok: true, args: [[], -3] });
  });

  it('accepts every JSON type', () => {
    const parsed = parseCustomCase(
      [...params, ...params, ...one, ...one],
      ['null', 'true', '"a b"', '1.5', '{"k": [1, {"z": false}]}', '[[1, 2], ["x"]]'],
    );
    expect(parsed).toEqual({ ok: true, args: [null, true, 'a b', 1.5, { k: [1, { z: false }] }, [[1, 2], ['x']]] });
  });

  it('a problem without parameters takes an empty case', () => {
    expect(parseCustomCase([], [])).toEqual({ ok: true, args: [] });
  });

  it('reports an empty field on that field only', () => {
    expect(parseCustomCase(params, ['[1]', ''])).toEqual({ ok: false, errors: [null, MESSAGES.empty], general: null });
    expect(parseCustomCase(params, ['  \n', '\t'])).toEqual({ ok: false, errors: [MESSAGES.empty, MESSAGES.empty], general: null });
  });

  it.each([
    ['a Python boolean', 'True'],
    ['None', 'None'],
    ['single quotes', "'abc'"],
    ['a tuple', '(1, 2)'],
    ['a trailing comma', '[1, 2,]'],
    ['an unclosed list', '[1, 2'],
    ['two values', '1 2'],
    ['NaN', 'NaN'],
    ['Infinity', '-Infinity'],
    ['a hex number', '0x10'],
    ['an expression', '1 + 1'],
    ['bare text', 'abc'],
  ])('rejects %s as not JSON', (_label, text) => {
    expect(parseCustomCase(one, [text])).toEqual({ ok: false, errors: [MESSAGES.notJson], general: null });
  });

  it('rejects a number past the float range, at any depth', () => {
    expect(parseCustomCase(one, ['1e999'])).toEqual({ ok: false, errors: [MESSAGES.number], general: null });
    expect(parseCustomCase(one, ['{"a": [1, [-1e999]]}'])).toMatchObject({ errors: [MESSAGES.number] });
  });

  it('accepts the largest safe integers and rejects the ones past them, at any depth', () => {
    expect(parseCustomCase(params, ['9007199254740991', '-9007199254740991'])).toEqual({
      ok: true, args: [Number.MAX_SAFE_INTEGER, Number.MIN_SAFE_INTEGER],
    });
    expect(parseCustomCase(one, ['9007199254740992'])).toEqual({ ok: false, errors: [MESSAGES.integer], general: null });
    expect(parseCustomCase(one, ['[1, {"k": [-9007199254740993]}]'])).toMatchObject({ errors: [MESSAGES.integer] });
    expect(parseCustomCase(one, ['12345678901234567890'])).toMatchObject({ errors: [MESSAGES.integer] });
    expect(parseCustomCase(one, ['-9007199254740992'])).toMatchObject({ errors: [MESSAGES.integer] });
  });

  it('accepts a number from 1e21 up when it is written with a fraction or an exponent', () => {
    expect(parseCustomCase(one, ['1e21'])).toEqual({ ok: true, args: [1e21] });
    expect(parseCustomCase(one, ['1e300'])).toEqual({ ok: true, args: [1e300] });
    expect(parseCustomCase(one, ['[-2.5E+30, 1.2345678901234567e21, {"k": -1e21}]'])).toEqual({
      ok: true, args: [[-2.5e30, 1.2345678901234567e21, { k: -1e21 }]],
    });
  });

  it('refuses a whole number past the safe integers and below 1e21, however it is written', () => {
    for (const text of ['1e16', '9007199254740993.0', '1.2345678901234567e20', '-9.99e20', '[1, {"k": 1e20}]', '9007199254740992.0']) {
      expect(parseCustomCase(one, [text]), text).toEqual({ ok: false, errors: [MESSAGES.rounded], general: null });
    }
  });

  it('accepts whole numbers within the safe integers written as floats, fractions of any size, and values that read as zero', () => {
    expect(parseCustomCase(one, ['[2.0, 1e15, 9007199254740991.0, 1.5e15]'])).toMatchObject({ ok: true });
    expect(parseCustomCase(one, ['[0.1, 1e-300, 123456789.125, -1e-400, 0.0, -0]'])).toEqual({
      ok: true, args: [[0.1, 1e-300, 123456789.125, -0, 0, -0]],
    });
  });

  it('an integer written out beside an accepted float is what is refused', () => {
    // Mixed with an integer written out: the integer is what is refused.
    expect(parseCustomCase(one, ['[1e21, 12345678901234567890]'])).toMatchObject({ errors: [MESSAGES.integer] });
  });

  it('digits inside text are not numbers', () => {
    expect(parseCustomCase(one, ['"12345678901234567890"'])).toEqual({ ok: true, args: ['12345678901234567890'] });
    expect(parseCustomCase(one, ['{"99999999999999999999": "a \\" 88888888888888888888"}'])).toMatchObject({ ok: true });
  });

  it('rejects an object that names a key twice, at any depth', () => {
    expect(parseCustomCase(one, ['{"a": 1, "a": 2}'])).toEqual({ ok: false, errors: [MESSAGES.duplicateKey], general: null });
    expect(parseCustomCase(one, ['[{"a": {"b": 1, "c": 2, "b": 3}}]'])).toMatchObject({ errors: [MESSAGES.duplicateKey] });
    // The same key written with an escape.
    expect(parseCustomCase(one, ['{"a": 1, "\\u0061": 2}'])).toMatchObject({ errors: [MESSAGES.duplicateKey] });
  });

  it('the same key in different objects, or as a value, is not a repeat', () => {
    expect(parseCustomCase(one, ['[{"a": 1}, {"a": 2}]'])).toMatchObject({ ok: true });
    expect(parseCustomCase(one, ['{"a": {"a": "a"}, "b": ["a", "a"]}'])).toMatchObject({ ok: true });
    expect(parseCustomCase(one, ['{"a": [{"x": 1}], "b": {"x": 1}, "x": 1}'])).toMatchObject({ ok: true });
  });

  it('what a field can hold is what the other fields leave of the limit', () => {
    expect(fieldMaxLength(['', ''], 0)).toBe(CUSTOM_CASE_MAX_LENGTH);
    expect(fieldMaxLength(['abc', 'x'.repeat(100)], 0)).toBe(CUSTOM_CASE_MAX_LENGTH - 100);
    expect(fieldMaxLength(['abc', 'x'.repeat(100)], 1)).toBe(CUSTOM_CASE_MAX_LENGTH - 3);
    expect(fieldMaxLength(['x'.repeat(CUSTOM_CASE_MAX_LENGTH), ''], 1)).toBe(0);
    // Fields filled to what they can hold are a case within the limit.
    const first = `"${'x'.repeat(4_000)}"`;
    const room = fieldMaxLength([first, ''], 1);
    expect(parseCustomCase(params, [first, `"${'y'.repeat(room - 2)}"`])).toMatchObject({ ok: true });
  });

  it('accepts fractions and exponents within range', () => {
    expect(parseCustomCase(params, ['[0.1, -2.5e-3]', '1e3'])).toEqual({ ok: true, args: [[0.1, -0.0025], 1000] });
  });

  it('accepts nesting up to the limit and rejects deeper values', () => {
    const nest = (depth: number) => '['.repeat(depth) + ']'.repeat(depth);
    expect(parseCustomCase(one, [nest(CUSTOM_CASE_BOUNDS.maxDepth)])).toMatchObject({ ok: true });
    expect(parseCustomCase(one, [nest(CUSTOM_CASE_BOUNDS.maxDepth + 1)])).toEqual({
      ok: false, errors: [MESSAGES.nested], general: null,
    });
    expect(parseCustomCase(one, [nest(4_000)])).toMatchObject({ errors: [MESSAGES.nested] });
  });

  it('holds the fields together to the length limit', () => {
    const half = CUSTOM_CASE_MAX_LENGTH / 2;
    const text = (length: number) => `"${'a'.repeat(length - 2)}"`;
    expect(parseCustomCase(params, [text(half), text(half)])).toMatchObject({ ok: true });
    expect(parseCustomCase(params, [text(half), text(half + 1)])).toEqual({
      ok: false, errors: [null, null], general: MESSAGES.tooLong,
    });
  });

  it('a case within the length limit is always within the size bound', () => {
    const dense = `[${Array.from({ length: (CUSTOM_CASE_MAX_LENGTH - 2) / 2 }, () => '1').join(',')}]`;
    expect(dense.length).toBeLessThanOrEqual(CUSTOM_CASE_MAX_LENGTH);
    expect(parseCustomCase(one, [dense])).toMatchObject({ ok: true });
    const keys = `{${Array.from({ length: 1_000 }, (_, i) => `"${i}":0`).join(',')}}`;
    expect(keys.length).toBeLessThanOrEqual(CUSTOM_CASE_MAX_LENGTH);
    expect(parseCustomCase(one, [keys])).toMatchObject({ ok: true });
  });

  it('rejects a number of values other than the number of parameters', () => {
    expect(parseCustomCase(params, ['[1]'])).toEqual({ ok: false, errors: [null], general: 'This problem takes 2 arguments.' });
    expect(parseCustomCase(one, ['"a"', '1'])).toEqual({ ok: false, errors: [null, null], general: 'This problem takes 1 argument.' });
  });

  it('accepts nothing unless every field is valid', () => {
    expect(parseCustomCase(params, ['[1, 2]', 'x'])).toEqual({ ok: false, errors: [null, MESSAGES.notJson], general: null });
  });
});

describe('custom case storage', () => {
  const draft = { enabled: true, inputs: ['[3, 3]', '6'] };

  it('starts with one empty field per parameter, not in use', () => {
    expect(emptyCustomCase(2)).toEqual({ enabled: false, inputs: ['', ''] });
    expect(emptyCustomCase(0)).toEqual({ enabled: false, inputs: [] });
  });

  it('stores and reads back the case of a scope', () => {
    const { storage } = memoryStorage();
    expect(readCustomCase(storage, scope(), 2)).toBeNull();
    expect(saveCustomCase(storage, scope(), draft)).toBe(true);
    expect(readCustomCase(storage, scope(), 2)).toEqual(draft);
  });

  it('keeps what was typed in a case that is no longer in use', () => {
    const { storage } = memoryStorage();
    saveCustomCase(storage, scope(), { enabled: false, inputs: ['[1', ''] });
    expect(readCustomCase(storage, scope(), 2)).toEqual({ enabled: false, inputs: ['[1', ''] });
  });

  it('keeps one case per member, problem and language', () => {
    const { storage } = memoryStorage();
    const scopes = [scope(), scope({ memberId: 'me-2' }), scope({ slug: 'three-sum' }), scope({ language: 'js' })];
    scopes.forEach((sc, i) => saveCustomCase(storage, sc, { enabled: true, inputs: [String(i), '0'] }));
    scopes.forEach((sc, i) => expect(readCustomCase(storage, sc, 2)?.inputs[0]).toBe(String(i)));
  });

  it('ids that contain the separator do not share a key', () => {
    expect(keyOf(scope({ memberId: 'a:b', slug: 'c' }))).not.toBe(keyOf(scope({ memberId: 'a', slug: 'b:c' })));
  });

  it('a case not in use with nothing typed removes the entry', () => {
    const { storage, items } = memoryStorage();
    saveCustomCase(storage, scope(), draft);
    expect(saveCustomCase(storage, scope(), { enabled: false, inputs: ['', ''] })).toBe(true);
    expect(items.size).toBe(0);
    // In use with empty fields is still a choice to keep.
    // In use with nothing typed is not kept either.
    expect(saveCustomCase(storage, scope(), { enabled: true, inputs: ['', ' \n'] })).toBe(true);
    expect(readCustomCase(storage, scope(), 2)).toBeNull();
    expect(isEmptyCustomCase(['', ' \n'])).toBe(true);
    expect(isEmptyCustomCase(['', '0'])).toBe(false);
  });

  it('does not store a case longer than a case can be, and keeps the stored one', () => {
    const { storage } = memoryStorage();
    saveCustomCase(storage, scope(), draft);
    expect(saveCustomCase(storage, scope(), { enabled: true, inputs: ['a'.repeat(CUSTOM_CASE_MAX_LENGTH), 'b'] })).toBe(false);
    expect(readCustomCase(storage, scope(), 2)).toEqual(draft);
  });

  it('removes an entry written for another number of parameters', () => {
    const { storage, items } = memoryStorage();
    saveCustomCase(storage, scope(), draft);
    expect(readCustomCase(storage, scope(), 3)).toBeNull();
    expect(items.size).toBe(0);
  });

  it.each([
    ['text that is not JSON', 'nope'],
    ['another shape', '{"inputs":"[1]","enabled":true,"at":1}'],
    ['a field that is not text', '{"inputs":[1,2],"enabled":true,"at":1}'],
    ['a missing time', '{"inputs":["1","2"],"enabled":true}'],
    ['an entry longer than a case can be', JSON.stringify({ inputs: ['a'.repeat(CUSTOM_CASE_MAX_LENGTH + 1), ''], enabled: true, at: 1 })],
  ])('removes %s found under the key', (_label, raw) => {
    const { storage, items } = memoryStorage();
    items.set(keyOf(scope()), raw);
    expect(readCustomCase(storage, scope(), 2)).toBeNull();
    expect(items.size).toBe(0);
  });

  it('answers normally without a storage, without a member, and when the storage is blocked or full', () => {
    expect(readCustomCase(null, scope(), 2)).toBeNull();
    expect(readCustomCase(memoryStorage().storage, null, 2)).toBeNull();
    expect(saveCustomCase(null, scope(), draft)).toBe(false);
    expect(saveCustomCase(memoryStorage().storage, null, draft)).toBe(false);
    expect(readCustomCase(blocked, scope(), 2)).toBeNull();
    expect(saveCustomCase(blocked, scope(), draft)).toBe(false);
    expect(saveCustomCase(memoryStorage(10).storage, scope(), draft)).toBe(false);
  });

  it('keeps at most the cap, dropping the least recently edited', () => {
    const { storage, items } = memoryStorage();
    for (let i = 0; i < MAX_CUSTOM_CASES; i += 1) saveCustomCase(storage, scope({ slug: `p${i}` }), draft, 1_000 + i);
    // Editing an existing case drops nothing.
    saveCustomCase(storage, scope({ slug: 'p0' }), draft, 5_000);
    expect(items.size).toBe(MAX_CUSTOM_CASES);
    saveCustomCase(storage, scope({ slug: 'new' }), draft, 6_000);
    expect(items.size).toBe(MAX_CUSTOM_CASES);
    expect(readCustomCase(storage, scope({ slug: 'p1' }), 2)).toBeNull();
    expect(readCustomCase(storage, scope({ slug: 'p0' }), 2)).toEqual(draft);
    expect(readCustomCase(storage, scope({ slug: 'new' }), 2)).toEqual(draft);
  });

  it('is kept apart from the code drafts: neither reads, counts nor removes the other', () => {
    const { storage, items } = memoryStorage();
    const starter = 'def f():\n    pass';
    saveDraft(storage, scope(), 'def f():\n    return 1', starter);
    saveCustomCase(storage, scope(), draft);
    expect(items.size).toBe(2);
    expect(keyOf(scope())).not.toBe(draftKey(scope()));
    // Saving a draft walks the stored drafts and removes unreadable ones; a custom case is not one of them.
    saveDraft(storage, scope({ slug: 'other' }), 'def g():\n    return 2', starter);
    expect(readCustomCase(storage, scope(), 2)).toEqual(draft);
    expect(readDraft(storage, scope(), starter)?.code).toBe('def f():\n    return 1');
  });

  it('signing out removes the custom cases of that member and of nobody else', () => {
    const { storage } = memoryStorage();
    saveCustomCase(storage, scope(), draft);
    saveCustomCase(storage, scope({ slug: 'three-sum' }), draft);
    saveCustomCase(storage, scope({ memberId: 'me-2' }), draft);
    discardMemberDrafts(storage, 'me-1');
    expect(readCustomCase(storage, scope(), 2)).toBeNull();
    expect(readCustomCase(storage, scope({ slug: 'three-sum' }), 2)).toBeNull();
    expect(readCustomCase(storage, scope({ memberId: 'me-2' }), 2)).toEqual(draft);
    saveCustomCase(storage, scope(), draft);
    clearMemberDrafts(storage, 'me-1');
    expect(readCustomCase(storage, scope(), 2)).toBeNull();
  });
});
