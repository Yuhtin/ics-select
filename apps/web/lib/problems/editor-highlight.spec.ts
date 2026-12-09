import { describe, expect, it } from 'vitest';
import { pythonLanguage } from '@codemirror/lang-python';
import { classifyPython, type SemanticKind } from './editor-highlight';

/** The `text:kind` pairs found in a piece of Python, in document order. */
function classify(code: string): string[] {
  const tree = pythonLanguage.parser.parse(code);
  return classifyPython(tree, (from, to) => code.slice(from, to)).map((r) => `${code.slice(r.from, r.to)}:${r.kind}`);
}

const of = (kind: SemanticKind, found: string[]) =>
  found.filter((entry) => entry.endsWith(`:${kind}`)).map((entry) => entry.slice(0, -kind.length - 1));

describe('classifyPython', () => {
  it('marks the names of parameter, variable and return annotations as types', () => {
    const found = classify('def two_sum(nums: list[int], target: int) -> list[int]:\n    seen: dict[int, str] = {}\n');
    expect(of('type', found)).toEqual(['list', 'int', 'int', 'list', 'int', 'dict', 'int', 'str']);
  });

  it('marks nested, dotted and union annotations as types', () => {
    const found = classify('def f(a: Optional[List[int]], b: typing.Deque, c: int | None): pass\n');
    expect(of('type', found)).toEqual(['Optional', 'List', 'int', 'typing', 'Deque', 'int']);
  });

  it('leaves the function name, the parameters and plain variables unmarked', () => {
    const found = classify('def two_sum(nums, target):\n    seen = nums\n    return seen\n');
    expect(found).toEqual(['::punctuation']);
  });

  it('marks builtin functions, whether called or passed around', () => {
    const found = classify('for i, x in enumerate(nums):\n    print(len(nums), key=max)\n');
    expect(of('builtin', found)).toEqual(['enumerate', 'print', 'len', 'max']);
  });

  it('marks builtin types and exception classes outside annotations', () => {
    const found = classify('seen = dict()\nraise ValueError(str(1))\n');
    expect(of('type', found)).toEqual(['dict', 'ValueError', 'str']);
  });

  it('marks the plain base classes of a class, not its name, keyword or starred arguments', () => {
    expect(of('type', classify('class Node(Base, metaclass=Meta):\n    pass\n'))).toEqual(['Base']);
    expect(of('type', classify('class A(B, *bases, **kw):\n    pass\n'))).toEqual(['B']);
  });

  it('marks self and cls wherever they appear', () => {
    const found = classify('class A:\n    def m(self, n):\n        self.n = n\n    @classmethod\n    def c(cls): return cls\n');
    expect(of('self', found)).toEqual(['self', 'self', 'cls', 'cls']);
  });

  it('marks a decorator up to its arguments', () => {
    const found = classify('@staticmethod\ndef a(): pass\n@functools.lru_cache(maxsize=None)\ndef b(): pass\n');
    expect(of('decorator', found)).toEqual(['@staticmethod', '@functools.lru_cache']);
    expect(of('builtin', found)).toEqual([]);
  });

  it('marks module, class and function docstrings, not other strings', () => {
    const found = classify('"""Module."""\nclass A:\n    # note\n    """Class."""\n    def m(self):\n        "Method."\n        x = "value"\n        "loose"\n');
    expect(of('docstring', found)).toEqual(['"""Module."""', '"""Class."""', '"Method."']);
  });

  it('accepts raw docstrings and refuses bytes literals', () => {
    expect(of('docstring', classify('def f():\n    r"""Raw \\d."""\n'))).toEqual(['r"""Raw \\d."""']);
    expect(of('docstring', classify('def f():\n    b"bytes"\n'))).toEqual([]);
    expect(of('docstring', classify('def f():\n    Rb"bytes"\n'))).toEqual([]);
  });

  it.each([
    ['if', 'if x:\n    "s"\n'],
    ['else', 'if x:\n    pass\nelse:\n    "s"\n'],
    ['for', 'for x in y:\n    "s"\n'],
    ['while', 'while x:\n    "s"\n'],
    ['try', 'try:\n    "s"\nfinally:\n    pass\n'],
    ['except', 'try:\n    pass\nexcept E:\n    "s"\n'],
    ['finally', 'try:\n    pass\nfinally:\n    "s"\n'],
    ['with', 'with x:\n    "s"\n'],
  ])('treats a string that opens a %s body as an ordinary string', (_, code) => {
    expect(of('docstring', classify(code))).toEqual([]);
    expect(of('docstring', classify(`def f():\n${code.replace(/^/gm, '    ')}`))).toEqual([]);
  });

  // The code's own bindings: the name is plain where it is bound.
  it.each([
    ['a parameter', 'def f(id, max=1, *list, **dict): pass\n'],
    ['a lambda parameter', 'g = lambda max, min: 0\n'],
    ['a keyword argument name', 'f(id=3, key=4, type=5)\n'],
    ['an assignment target', 'max = 3\n'],
    ['a chained assignment target', 'min = max = 3\n'],
    ['a list assigned to a builtin name', 'list = []\n'],
    ['an augmented assignment target', 'sum += 1\n'],
    ['an annotated target without a value', 'id: "T"\n'],
    ['an annotated target with a value', 'max: "T" = 3\n'],
    ['tuple targets', 'min, max = 1, 2\n'],
    ['nested and bracketed targets', 'min, (max, sum) = 1, (2, 3)\n[id, len] = 4, 5\n'],
    ['a starred target', '*list, max = xs\n'],
    ['a walrus target', 'if (max := 10) > 5: pass\n'],
    ['for targets', 'for id, (min, max) in pairs: pass\n'],
    ['a comprehension target', 'ys = [1 for max in xs]\n'],
    ['a with-as target', 'with ctx() as input: pass\n'],
    ['an except-as target', 'try:\n    pass\nexcept E as type:\n    pass\n'],
    ['an imported name', 'import input\n'],
    ['a from-import name and its module path', 'from format import hash\n'],
    ['an import-as name', 'import numpy as sum\nfrom a import b as max\n'],
    ['a global name', 'def f():\n    global max, min\n'],
    ['a nonlocal name', 'def f():\n    nonlocal max\n'],
    ['a del target', 'del max, min\n'],
    ['a function name', 'def max(): pass\n'],
    ['a class name', 'class list: pass\n'],
    ['an exception-like name that is assigned', 'ParseError = 1\nMyWarning: "T" = 2\n'],
  ])('leaves %s plain', (_, code) => {
    const found = classify(code);
    expect(of('builtin', found)).toEqual([]);
    expect(of('type', found)).toEqual([]);
  });

  it('still marks the value of a keyword argument and of a parameter default', () => {
    expect(of('builtin', classify('f(id=3, key=max)\n'))).toEqual(['max']);
    expect(of('builtin', classify('def f(key=len): pass\n'))).toEqual(['len']);
    expect(of('type', classify('x = dict(default=list)\n'))).toEqual(['dict', 'list']);
  });

  it('still marks the value side of an assignment, a loop and an attribute or item target', () => {
    expect(of('builtin', classify('best = max(xs)\nfor i in sorted(xs): pass\n'))).toEqual(['max', 'sorted']);
    expect(of('builtin', classify('a, b = min, max\nx = (len, sum)\n'))).toEqual(['min', 'max', 'len', 'sum']);
    expect(of('builtin', classify('cache[id(x)] = 1\nvars(o).x = 2\n'))).toEqual(['id', 'vars']);
    expect(of('type', classify('try:\n    pass\nexcept (ValueError, KeyError) as e:\n    pass\n'))).toEqual(['ValueError', 'KeyError']);
  });

  it('leaves a builtin name plain after the document binds it, and marked before', () => {
    const found = classify('a = max(1, 2)\nmax = 3\nb = max + len(x)\ndef f(len): pass\nc = len\n');
    expect(of('builtin', found)).toEqual(['max', 'len']);
  });

  it('keeps a keyword argument name from shadowing the builtin', () => {
    expect(of('builtin', classify('f(max=1)\nb = max(2, 3)\n'))).toEqual(['max']);
  });

  it('applies shadowing to builtin types and exception names too', () => {
    const found = classify('list = [1]\nx = list\nValueError = 1\nraise ValueError\ny = dict()\n');
    expect(of('type', found)).toEqual(['dict']);
  });

  it('finds a binding outside the requested window', () => {
    const code = 'max = 3\nprint(max)\n';
    const tree = pythonLanguage.parser.parse(code);
    const found = classifyPython(tree, (from, to) => code.slice(from, to), 8, code.length);
    expect(found).toEqual([{ from: 8, to: 13, kind: 'builtin' }]);
  });

  it('marks the return arrow as an operator and colons as punctuation', () => {
    const found = classify('def f(a: int) -> int:\n    return a\n');
    expect(of('operator', found)).toEqual(['->']);
    expect(of('punctuation', found)).toEqual([':', ':']);
  });

  it('only reports ranges inside the requested window', () => {
    const code = 'print(1)\nprint(2)\nprint(3)\n';
    const tree = pythonLanguage.parser.parse(code);
    const found = classifyPython(tree, (from, to) => code.slice(from, to), 9, 17);
    expect(found).toEqual([{ from: 9, to: 14, kind: 'builtin' }]);
  });
});
