import { findUnsafeInteger, validateProblemSeed, type ProblemSeed } from './problem-seed';

const seed = (o: Partial<ProblemSeed> = {}): ProblemSeed => ({
  slug: 'sum', title: 'Sum', libraryItem: null, statement: 'x', functionName: 'add',
  params: [{ name: 'a', type: 'int' }, { name: 'b', type: 'int' }], returnType: 'int',
  starterCode: 'def add(a, b):\n    pass\n', comparison: 'EXACT', harness: 'FUNCTION', wave: 1, hints: [],
  solutionCode: 'def add(a, b):\n    return a + b\n', solutionExplanation: 'x',
  examples: [{ args: [1, 2], expected: 3 }], battery: [{ args: [2, 2], expected: 4 }],
  ...o,
});

describe('findUnsafeInteger', () => {
  it.each([
    [1, null],
    [Number.MAX_SAFE_INTEGER, null],
    [Number.MIN_SAFE_INTEGER, null],
    [1.5, null],
    ['9007199254740993', null],
    [[1, [2, { a: [3] }]], null],
    [2 ** 53, '(root)'],
    [-(2 ** 53), '(root)'],
    [[1, [2, 2 ** 60]], '[1][1]'],
    [{ a: [0, { b: 1e20 }] }, '.a[1].b'],
  ])('%j -> %j', (value, path) => {
    expect(findUnsafeInteger(value)).toBe(path);
  });
});

describe('validateProblemSeed', () => {
  it('accepts a well-formed problem', () => {
    expect(() => validateProblemSeed(seed())).not.toThrow();
  });

  it('requires an example case', () => {
    expect(() => validateProblemSeed(seed({ examples: [] }))).toThrow('[sum] needs at least one example case');
  });

  it('requires starter and solution to define the declared function', () => {
    expect(() => validateProblemSeed(seed({ starterCode: 'def other():\n    pass\n' }))).toThrow(/starter code/);
    expect(() => validateProblemSeed(seed({ solutionCode: 'def other():\n    pass\n' }))).toThrow(/solution/);
  });

  it('requires one arg per declared param', () => {
    expect(() => validateProblemSeed(seed({ battery: [{ args: [1], expected: 1 }] }))).toThrow(
      '[sum] battery case 0 has 1 args, expected 2',
    );
  });

  it('rejects an unsafe integer in args, at any depth', () => {
    const p = seed({ params: [{ name: 'xs', type: 'list[list[int]]' }], examples: [{ args: [[[1], [2, 2 ** 53]]], expected: 0 }], battery: [] });
    expect(() => validateProblemSeed(p)).toThrow(
      '[sum] example 0: args[0][1][1] is an integer outside the safe range (±9007199254740991) and cannot be stored exactly',
    );
  });

  it('rejects an unsafe integer in expected', () => {
    expect(() => validateProblemSeed(seed({ battery: [{ args: [1, 2], expected: 2 ** 53 }] }))).toThrow(
      '[sum] battery case 0: expected is an integer outside the safe range',
    );
    expect(() => validateProblemSeed(seed({ battery: [{ args: [1, 2], expected: { total: [-(2 ** 55)] } }] }))).toThrow(
      'battery case 0: expected.total[0] is an integer outside the safe range',
    );
  });

  it('accepts well-formed constraints', () => {
    const constraints = {
      forbidden: [{ kind: 'operator' as const, names: ['Add', 'Sub'], message: 'This problem does not allow + or -.' }],
      immutableParams: ['a'],
    };
    expect(() => validateProblemSeed(seed({ constraints }))).not.toThrow();
    expect(() => validateProblemSeed(seed({ constraints: {} }))).not.toThrow();
  });

  it('rejects a forbidden rule with an unknown kind, no names or no message', () => {
    const rule = { kind: 'operator' as const, names: ['Add'], message: 'No +.' };
    const withRule = (o: object) => seed({ constraints: { forbidden: [rule, { ...rule, ...o } as typeof rule] } });
    expect(() => validateProblemSeed(withRule({ kind: 'keyword' }))).toThrow('[sum] forbidden rule 1 has unknown kind "keyword"');
    expect(() => validateProblemSeed(withRule({ names: [] }))).toThrow('[sum] forbidden rule 1 needs at least one name');
    expect(() => validateProblemSeed(withRule({ names: ['Add', ' '] }))).toThrow('[sum] forbidden rule 1 needs at least one name');
    expect(() => validateProblemSeed(withRule({ message: '  ' }))).toThrow('[sum] forbidden rule 1 needs a message');
  });

  it('accepts only known operator names in an operator rule', () => {
    const operators = (names: string[]) =>
      seed({ constraints: { forbidden: [{ kind: 'operator', names, message: 'Not allowed.' }] } });
    expect(() => validateProblemSeed(operators(['Div', 'FloorDiv', 'Pow', 'USub', 'Invert']))).not.toThrow();
    expect(() => validateProblemSeed(operators(['Div', '/']))).toThrow(
      '[sum] forbidden rule 0 names unknown operator "/" (expected one of Add, Sub, Mult,',
    );
    expect(() => validateProblemSeed(operators(['div']))).toThrow('unknown operator "div"');
    expect(() => validateProblemSeed(operators(['Eq']))).toThrow('unknown operator "Eq"');
    // Other kinds take free-form names.
    expect(() =>
      validateProblemSeed(seed({ constraints: { forbidden: [{ kind: 'call', names: ['anything'], message: 'No.' }] } })),
    ).not.toThrow();
  });

  it('rejects an immutable param that the function does not declare', () => {
    expect(() => validateProblemSeed(seed({ constraints: { immutableParams: ['a', 'nums'] } }))).toThrow(
      '[sum] immutable param "nums" is not a declared param',
    );
  });
});
