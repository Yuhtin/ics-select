import {
  CASE_VALUE_MAX_DEPTH,
  NOT_JSON,
  NOT_STORABLE_KEY,
  NOT_STORABLE_TEXT,
  PROBLEM_CASES_MAX_BYTES,
  TOO_DEEP,
  findCaseValueIssue,
  findUnsafeInteger,
  formatProblemIssue,
  isPythonIdentifier,
  libraryLinkIssues,
  problemSeedIssues,
  problemSetIssues,
  pythonParamNames,
  requiredType,
  stripPythonCommentsAndStrings,
  validateProblemSeed,
  type ProblemCaseSeed,
  type ProblemSeed,
} from './problem-seed';

// Ten distinct inputs: two examples and the smallest battery allowed.
const CASES: ProblemCaseSeed[] = Array.from({ length: 10 }, (_, i) => ({ args: [i, 1], expected: i + 1 }));

const seed = (o: Partial<ProblemSeed> = {}): ProblemSeed => ({
  slug: 'sum', title: 'Sum', libraryItem: null, statement: 'x', functionName: 'add',
  params: [{ name: 'a', type: 'int' }, { name: 'b', type: 'int' }], returnType: 'int',
  starterCode: 'def add(a: int, b: int) -> int:\n    pass', comparison: 'EXACT', harness: 'FUNCTION', wave: 1, hints: [],
  solutionCode: 'def add(a, b):\n    return a + b\n', solutionExplanation: 'x',
  examples: CASES.slice(0, 2), battery: CASES.slice(2),
  ...o,
});

/** The issues of one problem, each as the line the command prints. */
const lines = (p: ProblemSeed) => problemSeedIssues(p).map(formatProblemIssue);
const withBattery = (c: unknown) => seed({ battery: [...CASES.slice(2), c as ProblemCaseSeed] });
const withExample = (c: unknown) => seed({ examples: [...CASES.slice(0, 2), c as ProblemCaseSeed] });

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

const nested = (levels: number): unknown => {
  let value: unknown = 0;
  for (let i = 0; i < levels; i += 1) value = [value];
  return value;
};
const cyclic = (): unknown[] => {
  const list: unknown[] = [1];
  list.push(list);
  return list;
};

describe('findCaseValueIssue', () => {
  it.each<[string, unknown]>([
    ['scalars, lists and objects', [null, true, 1.5, 'a', [], { k: [1] }]],
    ['text outside the basic plane', ['😀', { 'ключ': 'ação' }]],
    ['nesting at the limit', nested(CASE_VALUE_MAX_DEPTH)],
  ])('accepts %s', (_label, value) => {
    expect(findCaseValueIssue(value)).toBeNull();
  });

  it.each<[string, unknown, string]>([
    ['undefined', undefined, '(root)'],
    ['NaN inside a list', [1, [Number.NaN]], '[1][0]'],
    ['an infinity inside an object', { a: Number.POSITIVE_INFINITY }, '.a'],
    ['a Date', [new Date(0)], '[0]'],
    ['a Set', new Set([1]), '(root)'],
    ['a function', [() => 1], '[0]'],
    ['a bigint', { n: BigInt(1) }, '.n'],
    // eslint-disable-next-line no-sparse-arrays
    ['a hole in a list', [1, , 3], '[1]'],
  ])('refuses %s as not JSON', (_label, value, path) => {
    expect(findCaseValueIssue(value)).toEqual({ path, message: NOT_JSON });
  });

  it.each<[string, unknown, string]>([
    ['U+0000 in a string', ['a\u0000b'], '[0]'],
    ['a lone high surrogate', { word: 'a\ud83d' }, '.word'],
    ['a lone low surrogate', '\ude00', '(root)'],
  ])('refuses %s', (_label, value, path) => {
    expect(findCaseValueIssue(value)).toEqual({ path, message: NOT_STORABLE_TEXT });
  });

  it.each<[string, unknown, string]>([
    ['U+0000 in an object key', [{ 'a\u0000': 1 }], '[0]'],
    ['a lone surrogate in an object key', { '\ud83d': 1 }, '(root)'],
  ])('refuses %s', (_label, value, path) => {
    expect(findCaseValueIssue(value)).toEqual({ path, message: NOT_STORABLE_KEY });
  });

  it('refuses nesting beyond the limit, for the whole value', () => {
    expect(findCaseValueIssue(nested(CASE_VALUE_MAX_DEPTH + 1))).toEqual({ path: '(root)', message: TOO_DEEP });
    expect(findCaseValueIssue(nested(50_000))).toEqual({ path: '(root)', message: TOO_DEEP });
  });

  it('refuses a value that contains itself the same way', () => {
    expect(findCaseValueIssue(cyclic())).toEqual({ path: '(root)', message: TOO_DEEP });
    const object: Record<string, unknown> = {};
    object.self = { again: object };
    expect(findCaseValueIssue(object)).toEqual({ path: '(root)', message: TOO_DEEP });
  });
});

describe('isPythonIdentifier', () => {
  it.each(['add', '_private', 'two_sum2', 'A'])('accepts %s', (name) => expect(isPythonIdentifier(name)).toBe(true));
  it.each(['', '2sum', 'two-sum', 'two sum', 'def', 'None', 'soma()', 'ação'])('refuses "%s"', (name) => {
    expect(isPythonIdentifier(name)).toBe(false);
  });
});

describe('stripPythonCommentsAndStrings', () => {
  it.each<[string, string, string]>([
    ['a comment', 'x = 1  # def f(a)\ny = 2', 'x = 1            \ny = 2'],
    ['a double-quoted string', 'x = "def f(a)"', 'x =           '],
    ['a single-quoted string', "x = 'a, b'", 'x =       '],
    ['an escaped quote inside a string', 'x = "a\\"b" + c', 'x =        + c'],
    ['a hash inside a string', 'x = "#" + c  # note', 'x =     + c        '],
    ['a quote inside a comment', "x = 1  # it's\ny = 2", 'x = 1        \ny = 2'],
    ['a triple-quoted string, keeping its line breaks', 'x = """a\n"b"\nc""" + d', 'x =     \n   \n     + d'],
    ["a triple-quoted string with single quotes", "x = '''a\nb'''", 'x =     \n    '],
    ['a prefixed string, keeping the prefix', 'x = rb"\\d" + f"{y}"', 'x = rb     + f     '],
    ['a string left open at the end of its line', 'x = "abc\ny = 2', 'x =     \ny = 2'],
  ])('blanks %s', (_label, code, stripped) => {
    expect(stripPythonCommentsAndStrings(code)).toBe(stripped);
  });
});

describe('requiredType', () => {
  it.each([
    ['list[int]', 'list[int]'],
    ['List[ List[int] ]', 'list[list[int]]'],
    ['Optional[list[int]]', 'list[int]'],
    ['typing.Optional[int]', 'int'],
    ['list[int] | None', 'list[int]'],
    ['None | list[int]', 'list[int]'],
    ['Optional[Optional[str] | None]', 'str'],
    ['list[Optional[int]]', 'list[optional[int]]'],
  ])('%s -> %s', (annotation, type) => {
    expect(requiredType(annotation)).toBe(type);
  });
});

describe('pythonParamNames', () => {
  it.each<[string, string, string[] | null]>([
    ['a space before the parenthesis', 'def f (a, b):\n    pass', ['a', 'b']],
    ['extra spaces', 'def   f(  a ,  b  ) :\n    pass', ['a', 'b']],
    ['an older name in a comment above the definition', '# def old_f(x, y)\ndef f(a, b):\n    pass', ['a', 'b']],
    ['a helper before the function', 'def helper(x):\n    return x\n\ndef f(a):\n    return helper(a)', ['a']],
    ['a helper after the function', 'def f(a):\n    return helper(a)\n\ndef helper(x, y):\n    return x', ['a']],
    ['a nested type hint', 'def f(pairs: dict[str, list[int]], k: int) -> list[int]:\n    pass', ['pairs', 'k']],
    ['a default holding a comma in a string', 'def f(text, sep=",", end=\'),\'):\n    pass', ['text', 'sep', 'end']],
    ['a default holding a lambda', 'def f(items, key=lambda a, b: a, reverse=False):\n    pass', ['items', 'key', 'reverse']],
    ['a default holding a tuple', 'def f(a, pair=(1, 2), b=[3, 4]):\n    pass', ['a', 'pair', 'b']],
    ['a signature over several lines with comments', 'def f(\n    a: int,  # first, the count\n    b: int,  # then (the) limit\n) -> int:\n    pass', ['a', 'b']],
    ['a definition only inside a docstring', 'def g(a):\n    """\ndef f(a, b):\n    """\n    return a', null],
    ['a definition only inside a comment', '# def f(a, b):\ndef g(a, b):\n    pass', null],
    ['a definition only inside a string', "TEXT = '''\ndef f(a, b):\n    pass\n'''", null],
    ['a definition nested in another function', 'def g(a, b):\n    def f(a, b):\n        return a\n    return f(a, b)', null],
    ['a method of a class', 'class Solution:\n    def f(self, a):\n        pass', null],
    ['a longer name with the same start', 'def f_helper(a):\n    pass', null],
  ])('%s', (_label, code, names) => {
    expect(pythonParamNames(code, 'f')).toEqual(names);
  });

  it.each<[string, string[] | null]>([
    ['def f(a, b):\n    pass', ['a', 'b']],
    ['def f():\n    pass', []],
    ['def f(nums: list[int], target: int) -> list[int]:\n    pass', ['nums', 'target']],
    ['def f(pairs: dict[str, tuple[int, int]], k: int = 3):\n    pass', ['pairs', 'k']],
    ['def f(\n    a: int,\n    b: int,\n) -> int:\n    pass', ['a', 'b']],
    ['def f(a, /, b, *, c, **rest):\n    pass', ['a', 'b', 'c', 'rest']],
    ['import math\n\ndef helper(x):\n    return x\n\ndef f(a):\n    return helper(a)', ['a']],
    ['def g(a):\n    pass', null],
    ['def f(a, b', null],
  ])('%j -> %j', (code, names) => {
    expect(pythonParamNames(code, 'f')).toEqual(names);
  });
});

describe('problemSeedIssues', () => {
  it('finds nothing in a well-formed problem', () => {
    expect(problemSeedIssues(seed())).toEqual([]);
  });

  it('reports every issue as an error naming the problem and the field', () => {
    expect(problemSeedIssues(seed({ title: ' ', statement: '' }))).toEqual([
      { slug: 'sum', field: 'title', message: 'is empty', severity: 'error' },
      { slug: 'sum', field: 'statement', message: 'is empty', severity: 'error' },
    ]);
  });

  it.each(['Two-Sum', 'two_sum', 'two--sum', '-two', 'two sum', '', 'a'.repeat(101)])('refuses the slug "%s"', (slug) => {
    expect(lines(seed({ slug }))).toEqual([
      `${slug}: slug: is not in the route format (lowercase letters and digits joined by single hyphens, at most 100 characters)`,
    ]);
  });

  it('requires a title', () => {
    expect(lines(seed({ title: '  ' }))).toEqual(['sum: title: is empty']);
  });

  it('requires a statement', () => {
    expect(lines(seed({ statement: '\n' }))).toEqual(['sum: statement: is empty']);
  });

  it('requires the function name to be a Python identifier', () => {
    expect(lines(seed({ functionName: 'two-sum' }))).toEqual(['sum: functionName: "two-sum" is not a Python identifier made of ASCII letters, digits and "_" (keywords excluded)']);
    expect(lines(seed({ functionName: 'class' }))).toEqual(['sum: functionName: "class" is not a Python identifier made of ASCII letters, digits and "_" (keywords excluded)']);
  });

  it('accepts only the FUNCTION harness', () => {
    expect(lines(seed({ harness: 'CLASS' as ProblemSeed['harness'] }))).toEqual([
      'sum: harness: "CLASS" is not supported yet; the only harness is FUNCTION',
    ]);
    expect(lines(seed({ harness: undefined as unknown as ProblemSeed['harness'] }))).toEqual([
      'sum: harness: "undefined" is not supported yet; the only harness is FUNCTION',
    ]);
  });

  it('requires a return type', () => {
    expect(lines(seed({ returnType: '  ' }))).toEqual(['sum: returnType: is empty']);
  });

  it.each([0, -1, 1.5, Number.NaN, '1', undefined])('refuses the wave %p', (wave) => {
    expect(lines(seed({ wave: wave as number }))).toEqual([
      `sum: wave: must be an integer of at least 1, but is ${JSON.stringify(wave)}`,
    ]);
  });

  it('accepts a wave from 1 up', () => {
    expect(lines(seed({ wave: 1 }))).toEqual([]);
    expect(lines(seed({ wave: 7 }))).toEqual([]);
  });

  it.each(['target-sum', '2nd', 'for', 'número', ''])('requires each param name to be a Python identifier: "%s"', (name) => {
    const p = seed({ params: [{ name: 'a', type: 'int' }, { name, type: 'int' }] });
    expect(lines(p)).toEqual(expect.arrayContaining([
      `sum: params[1].name: "${name}" is not a Python identifier made of ASCII letters, digits and "_" (keywords excluded)`,
    ]));
  });

  it('requires the param names to be distinct', () => {
    const p = seed({
      params: [{ name: 'a', type: 'int' }, { name: 'a', type: 'int' }],
      starterCode: 'def add(a, a):\n    pass',
      solutionCode: 'def add(a, a):\n    return a\n',
    });
    expect(lines(p)).toEqual(['sum: params[1].name: "a" is already the name of params[0]']);
  });

  it('requires the starter code to define the declared function', () => {
    expect(lines(seed({ starterCode: 'def other(a, b):\n    pass' }))).toEqual([
      'sum: starterCode: does not define the declared function (no top-level "def add(...)")',
    ]);
  });

  it.each(['\n', '\n\n\n', '  ', '\n    \n'])('refuses starter code ending with %j', (tail) => {
    expect(lines(seed({ starterCode: `def add(a: int, b: int) -> int:\n    pass${tail}` }))).toEqual([
      'sum: starterCode: ends with blank lines or spaces',
    ]);
  });

  it('requires the solution to define the declared function', () => {
    expect(lines(seed({ solutionCode: 'def other(a, b):\n    return a + b\n' }))).toEqual([
      'sum: solutionCode: does not define the declared function (no top-level "def add(...)")',
    ]);
  });

  it('does not take a definition inside a docstring for the function', () => {
    const solutionCode = 'def other(a, b):\n    """\ndef add(a, b):\n    """\n    return a + b\n';
    expect(lines(seed({ solutionCode }))).toEqual([
      'sum: solutionCode: does not define the declared function (no top-level "def add(...)")',
    ]);
  });

  it('does not take a definition inside a comment for the function', () => {
    expect(lines(seed({ starterCode: '# def add(a, b):\ndef other(a, b):\n    pass' }))).toEqual([
      'sum: starterCode: does not define the declared function (no top-level "def add(...)")',
    ]);
  });

  it('does not take a definition nested in another function for the function', () => {
    const solutionCode = 'def outer(a, b):\n    def add(a, b):\n        return a + b\n    return add(a, b)\n';
    expect(lines(seed({ solutionCode }))).toEqual([
      'sum: solutionCode: does not define the declared function (no top-level "def add(...)")',
    ]);
  });

  it('requires the solution parameters to match params', () => {
    expect(lines(seed({ solutionCode: 'def add(b, a):\n    return a + b\n' }))).toEqual([
      'sum: solutionCode: parameters (b, a) do not match params (a, b) in name and order',
    ]);
    expect(lines(seed({ solutionCode: 'def add(a, b, carry=0):\n    return a + b\n' }))).toEqual([
      'sum: solutionCode: parameters (a, b, carry) do not match params (a, b) in name and order',
    ]);
  });

  it('accepts helpers, comments and spacing around the definition', () => {
    const solutionCode = '# def old_add(x, y)\ndef helper(x):\n    return x\n\ndef add (a, b):\n    return helper(a) + b\n\ndef unused(z):\n    return z\n';
    expect(lines(seed({ solutionCode, starterCode: 'def  add( a , b ):\n    pass' }))).toEqual([]);
  });

  it.each([
    ['another name', 'def add(a, c):\n    pass', 'a, c'],
    ['another order', 'def add(b, a):\n    pass', 'b, a'],
    ['a missing parameter', 'def add(a):\n    pass', 'a'],
    ['an extra parameter', 'def add(a, b, c=0):\n    pass', 'a, b, c'],
  ])('requires the starter code parameters to match params: %s', (_label, starterCode, found) => {
    expect(lines(seed({ starterCode }))).toEqual([
      `sum: starterCode: parameters (${found}) do not match params (a, b) in name and order`,
    ]);
  });

  it('requires one argument per declared param, in examples and battery', () => {
    expect(lines(withBattery({ args: [1], expected: 1 }))).toEqual(['sum: battery[8].args: has 1 argument(s), params declares 2']);
    expect(lines(withExample({ args: [50, 1, 2], expected: 1 }))).toEqual([
      'sum: examples[2].args: has 3 argument(s), params declares 2',
    ]);
  });

  it('requires the arguments to be a list', () => {
    expect(lines(withBattery({ args: 5, expected: 1 }))).toEqual(['sum: battery[8].args: is not a list of arguments']);
  });

  it('accepts only JSON values in args and expected', () => {
    const notJson = 'is not a JSON value (null, boolean, finite number, string, list or object)';
    expect(lines(withBattery({ args: [50, [1, Number.NaN]], expected: 1 }))).toEqual([`sum: battery[8].args[1][1]: ${notJson}`]);
    expect(lines(withBattery({ args: [50, 1], expected: { at: new Date(0) } }))).toEqual([`sum: battery[8].expected.at: ${notJson}`]);
    expect(lines(withExample({ args: [50, 1], expected: Number.POSITIVE_INFINITY }))).toEqual([`sum: examples[2].expected: ${notJson}`]);
  });

  it('rejects text the database cannot store, naming the case', () => {
    const message = 'contains U+0000 or an unpaired surrogate, which the database cannot store';
    expect(lines(withBattery({ args: [50, ['ok', 'a\u0000b']], expected: 1 }))).toEqual([`sum: battery[8].args[1][1]: ${message}`]);
    expect(lines(withExample({ args: [50, 1], expected: 'a\ud83d' }))).toEqual([`sum: examples[2].expected: ${message}`]);
  });

  it('rejects an object key the database cannot store, naming the case', () => {
    expect(lines(withBattery({ args: [50, 1], expected: { count: { 'a\u0000': 1 } } }))).toEqual([
      'sum: battery[8].expected.count: has a key that contains U+0000 or an unpaired surrogate, which the database cannot store',
    ]);
  });

  it('rejects a case value nested beyond the limit', () => {
    expect(lines(withBattery({ args: [50, nested(CASE_VALUE_MAX_DEPTH + 1)], expected: 1 }))).toEqual([
      'sum: battery[8].args: is nested deeper than 64 levels or contains itself',
    ]);
    expect(lines(withBattery({ args: [50, 1], expected: nested(100_000) }))).toEqual([
      'sum: battery[8].expected: is nested deeper than 64 levels or contains itself',
    ]);
  });

  it('rejects a case value that contains itself', () => {
    expect(lines(withBattery({ args: [50, cyclic()], expected: 1 }))).toEqual([
      'sum: battery[8].args: is nested deeper than 64 levels or contains itself',
    ]);
    expect(lines(withExample({ args: [50, 1], expected: cyclic() }))).toEqual([
      'sum: examples[2].expected: is nested deeper than 64 levels or contains itself',
    ]);
  });

  it('rejects an unsafe integer in args, at any depth', () => {
    expect(lines(withExample({ args: [50, [[1], [2, 2 ** 53]]], expected: 0 }))).toEqual([
      'sum: examples[2].args[1][1][1]: is an integer outside the safe range (±9007199254740991) and cannot be stored exactly',
    ]);
  });

  it('rejects an unsafe integer in expected', () => {
    const message = 'is an integer outside the safe range (±9007199254740991) and cannot be stored exactly';
    expect(lines(withBattery({ args: [50, 1], expected: 2 ** 53 }))).toEqual([`sum: battery[8].expected: ${message}`]);
    expect(lines(withBattery({ args: [50, 1], expected: { total: [-(2 ** 55)] } }))).toEqual([
      `sum: battery[8].expected.total[0]: ${message}`,
    ]);
  });

  it('requires every case to have an expected output; null is one', () => {
    expect(lines(withBattery({ args: [50, 1] }))).toEqual(['sum: battery[8].expected: is missing']);
    expect(lines(withBattery({ args: [50, 1], expected: null }))).toEqual([]);
  });

  it('requires at least two examples', () => {
    expect(lines(seed({ examples: CASES.slice(0, 1) }))).toEqual(['sum: examples: has 1 case(s), needs at least 2']);
  });

  it('requires at least eight battery cases', () => {
    expect(lines(seed({ battery: CASES.slice(2, 9) }))).toEqual(['sum: battery: has 7 case(s), needs at least 8']);
  });

  it('rejects a battery case that repeats an example', () => {
    expect(lines(withBattery({ args: [1, 1], expected: 2 }))).toEqual(['sum: battery[8]: repeats the input of examples[1]']);
  });

  it('rejects a battery case that repeats another battery case, whatever the key order of an object', () => {
    const p = withBattery({ args: [{ x: 1, y: [2] }, 1], expected: 0 });
    p.battery.push({ args: [{ y: [2], x: 1 }, 1], expected: 0 });
    expect(lines(p)).toEqual(['sum: battery[9]: repeats the input of battery[8]']);
  });

  it('does not take cases that differ only in type or order for duplicates', () => {
    const p = withBattery({ args: [[1, 2], 1], expected: 0 });
    p.battery.push({ args: [[2, 1], 1], expected: 0 }, { args: ['1', 1], expected: 0 }, { args: [true, 1], expected: 0 });
    expect(lines(p)).toEqual([]);
  });

  it('requires a known comparison mode', () => {
    expect(lines(seed({ comparison: 'SORTED' as ProblemSeed['comparison'] }))).toEqual([
      'sum: comparison: "SORTED" is not a comparison mode (expected one of EXACT, ANY_ORDER_OUTER, ANY_ORDER_NESTED)',
    ]);
  });

  it.each(['list[int]', 'list[list[int]]', 'list', 'List[int]', 'Optional[list[int]]', 'list[int] | None', 'None | list[str]'])(
    'accepts the outer order-free comparison for the return type %s',
    (returnType) => {
      expect(lines(seed({ comparison: 'ANY_ORDER_OUTER', returnType }))).toEqual([]);
    },
  );

  it.each(['int', 'str', 'dict[str, list[int]]', 'tuple[int, int]', 'Optional[int]', 'listing', 'set[int]'])(
    'refuses the outer order-free comparison for the return type %s',
    (returnType) => {
      expect(lines(seed({ comparison: 'ANY_ORDER_OUTER', returnType }))).toEqual([
        `sum: comparison: ANY_ORDER_OUTER needs a list as return type, but returnType is "${returnType}"`,
      ]);
    },
  );

  it.each([
    'list[list[str]]',
    'list[tuple[int, int]]',
    'list[set[int]]',
    'List[List[int]]',
    'Optional[list[list[int]]]',
    'list[list[int]] | None',
    'list[ list[int] ]',
  ])('accepts the nested order-free comparison for the return type %s', (returnType) => {
    expect(lines(seed({ comparison: 'ANY_ORDER_NESTED', returnType }))).toEqual([]);
  });

  it.each(['list[int]', 'list', 'list[str]', 'list[dict[str, int]]', 'tuple[list[int]]', 'int', 'Optional[list[int]]'])(
    'refuses the nested order-free comparison for the return type %s',
    (returnType) => {
      expect(lines(seed({ comparison: 'ANY_ORDER_NESTED', returnType }))).toEqual([
        `sum: comparison: ANY_ORDER_NESTED needs a list of lists, tuples or sets as return type, but returnType is "${returnType}"`,
      ]);
    },
  );

  it('accepts any return type for the exact comparison', () => {
    expect(lines(seed({ comparison: 'EXACT', returnType: 'list[list[str]]' }))).toEqual([]);
    expect(lines(seed({ comparison: 'EXACT', returnType: 'int' }))).toEqual([]);
  });

  it('accepts well-formed constraints', () => {
    const constraints = {
      forbidden: [{ kind: 'operator' as const, names: ['Add', 'Sub'], message: 'This problem does not allow + or -.' }],
      immutableParams: ['a'],
    };
    expect(lines(seed({ constraints }))).toEqual([]);
    expect(lines(seed({ constraints: {} }))).toEqual([]);
  });

  it.each<[string, unknown]>([
    ['a list', []],
    ['null', null],
    ['forbidden that is not a list', { forbidden: 'Div' }],
    ['a rule without names', { forbidden: [{ kind: 'call', message: 'No.' }] }],
    ['a rule whose message is not text', { forbidden: [{ kind: 'call', names: ['pow'], message: 1 }] }],
    ['immutableParams that is not a list of names', { immutableParams: [0] }],
  ])('rejects constraints in another format: %s', (_label, constraints) => {
    expect(lines(seed({ constraints: constraints as ProblemSeed['constraints'] }))).toEqual([
      'sum: constraints: is not in the accepted format ({ forbidden?: { kind, names, message }[], immutableParams?: string[] })',
    ]);
  });

  const rule = { kind: 'operator' as const, names: ['Add'], message: 'No +.' };
  const withRule = (o: object) => seed({ constraints: { forbidden: [rule, { ...rule, ...o } as typeof rule] } });

  it('rejects a forbidden rule with an unknown kind', () => {
    expect(lines(withRule({ kind: 'keyword' }))).toEqual([
      'sum: constraints.forbidden[1]: has unknown kind "keyword" (expected one of operator, call, import, attribute)',
    ]);
  });

  it('rejects a forbidden rule with no names', () => {
    expect(lines(withRule({ names: [] }))).toEqual(['sum: constraints.forbidden[1]: needs at least one name']);
    expect(lines(withRule({ kind: 'call', names: ['pow', ' '] }))).toEqual(['sum: constraints.forbidden[1]: needs at least one name']);
  });

  it('rejects a forbidden rule with no message', () => {
    expect(lines(withRule({ message: '  ' }))).toEqual(['sum: constraints.forbidden[1]: needs a message']);
  });

  it('accepts only known operator names in an operator rule', () => {
    const operators = (names: string[]) =>
      seed({ constraints: { forbidden: [{ kind: 'operator', names, message: 'Not allowed.' }] } });
    expect(lines(operators(['Div', 'FloorDiv', 'Pow', 'USub', 'Invert']))).toEqual([]);
    expect(lines(operators(['Div', '/']))).toEqual([
      expect.stringMatching(/^sum: constraints\.forbidden\[0\]: names unknown operator "\/" \(expected one of Add, Sub, Mult,/),
    ]);
    expect(lines(operators(['div']))).toEqual([expect.stringContaining('unknown operator "div"')]);
    expect(lines(operators(['Eq']))).toEqual([expect.stringContaining('unknown operator "Eq"')]);
    // Other kinds take free-form names.
    expect(lines(seed({ constraints: { forbidden: [{ kind: 'call', names: ['anything'], message: 'No.' }] } }))).toEqual([]);
  });

  it('rejects an immutable param that the function does not declare', () => {
    expect(lines(seed({ constraints: { immutableParams: ['a', 'nums'] } }))).toEqual([
      'sum: constraints.immutableParams: "nums" is not a declared param',
    ]);
  });

  it('accepts zero to five hints', () => {
    expect(lines(seed({ hints: [] }))).toEqual([]);
    expect(lines(seed({ hints: ['1', '2', '3', '4', '5'] }))).toEqual([]);
    expect(lines(seed({ hints: ['1', '2', '3', '4', '5', '6'] }))).toEqual(['sum: hints: has 6 hints, at most 5 are allowed']);
  });

  it('rejects an empty hint and a hint that is not text', () => {
    expect(lines(seed({ hints: ['ok', '  '] }))).toEqual(['sum: hints[1]: is empty']);
    expect(lines(seed({ hints: [7 as unknown as string] }))).toEqual(['sum: hints[0]: is empty']);
    expect(lines(seed({ hints: 'one hint' as unknown as string[] }))).toEqual(['sum: hints: is not a list']);
  });

  it('requires a solution explanation', () => {
    expect(lines(seed({ solutionExplanation: ' \n' }))).toEqual(['sum: solutionExplanation: is empty']);
  });

  it('limits the serialized size of examples plus battery', () => {
    const big = 'x'.repeat(PROBLEM_CASES_MAX_BYTES / 2);
    expect(lines(withBattery({ args: [big, 1], expected: 0 }))).toEqual([]);
    const p = withBattery({ args: [big, 1], expected: 0 });
    p.battery.push({ args: [big, 2], expected: 0 });
    expect(lines(p)).toEqual([
      expect.stringMatching(/^sum: battery: examples and battery serialize to \d+ bytes, above the limit of 2000000$/),
    ]);
  });

  it('counts the serialized size in bytes, not characters', () => {
    // Three bytes per character in UTF-8.
    const text = '€'.repeat(PROBLEM_CASES_MAX_BYTES / 3);
    expect(lines(withBattery({ args: [text, 1], expected: 0 }))).toEqual([expect.stringContaining('above the limit of 2000000')]);
  });

  it('reports every issue of a problem, not only the first', () => {
    expect(lines(seed({ title: '', hints: [''], examples: [] }))).toEqual([
      'sum: title: is empty',
      'sum: hints[0]: is empty',
      'sum: examples: has 0 case(s), needs at least 2',
    ]);
  });
});

describe('libraryLinkIssues', () => {
  const ITEMS = [
    { title: 'LeetCode 1 — Sum', url: 'https://example.com/sum/', format: 'PROBLEM' },
    { title: 'Sum explained', url: 'https://example.com/video', format: 'VIDEO' },
  ];
  const linked = (libraryItem: ProblemSeed['libraryItem'], slug = 'sum') => seed({ slug, libraryItem });

  it('accepts a link to a PROBLEM item of the library seed', () => {
    expect(libraryLinkIssues([linked({ title: 'LeetCode 1 — Sum', url: 'https://example.com/sum/' })], ITEMS)).toEqual([]);
  });

  it('warns about a problem that declares no library item', () => {
    expect(libraryLinkIssues([linked(null)], ITEMS)).toEqual([
      { slug: 'sum', field: 'libraryItem', message: 'is not declared, so the problem is not linked to a library item', severity: 'warning' },
    ]);
  });

  it.each([
    ['another title', { title: 'LeetCode 1 - Sum', url: 'https://example.com/sum/' }],
    ['another url', { title: 'LeetCode 1 — Sum', url: 'https://example.com/sum' }],
  ])('rejects a declared item that the library seed does not have: %s', (_label, libraryItem) => {
    expect(libraryLinkIssues([linked(libraryItem)], ITEMS)).toEqual([
      {
        slug: 'sum',
        field: 'libraryItem',
        message: `"${libraryItem.title}" (${libraryItem.url}) is not an item of the library seed`,
        severity: 'error',
      },
    ]);
  });

  it('rejects a declared item whose format is not PROBLEM', () => {
    const issues = libraryLinkIssues([linked({ title: 'Sum explained', url: 'https://example.com/video' })], ITEMS);
    expect(issues.map(formatProblemIssue)).toEqual([
      'sum: libraryItem: "Sum explained" (https://example.com/video) has format VIDEO in the library seed, expected PROBLEM',
    ]);
  });

  it('rejects two problems linked to the same item', () => {
    const libraryItem = { title: 'LeetCode 1 — Sum', url: 'https://example.com/sum/' };
    const issues = libraryLinkIssues([linked(libraryItem), linked(libraryItem, 'sum-again')], ITEMS);
    expect(issues.map(formatProblemIssue)).toEqual([
      'sum-again: libraryItem: "LeetCode 1 — Sum" (https://example.com/sum/) is already linked by problem "sum"',
    ]);
  });
});

describe('problemSetIssues', () => {
  it('finds nothing in distinct well-formed problems', () => {
    expect(problemSetIssues([seed(), seed({ slug: 'sum-two' })])).toEqual([]);
  });

  it('rejects a slug used by two problems', () => {
    expect(problemSetIssues([seed(), seed({ slug: 'other' }), seed()]).map(formatProblemIssue)).toEqual([
      'sum: slug: is used by more than one problem (repeated at position 3)',
    ]);
  });

  it("includes each problem's own issues", () => {
    expect(problemSetIssues([seed(), seed({ slug: 'other', title: '' })]).map(formatProblemIssue)).toEqual(['other: title: is empty']);
  });

  it('checks the library links only when the library items are given', () => {
    expect(problemSetIssues([seed()])).toEqual([]);
    expect(problemSetIssues([seed()], []).map((i) => [i.field, i.severity])).toEqual([['libraryItem', 'warning']]);
  });
});

describe('validateProblemSeed', () => {
  it('accepts a well-formed problem', () => {
    expect(() => validateProblemSeed(seed())).not.toThrow();
  });

  it('throws one line per issue', () => {
    expect(() => validateProblemSeed(seed({ title: '', statement: '' }))).toThrow('sum: title: is empty\nsum: statement: is empty');
  });
});
