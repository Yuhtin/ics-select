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

  it('marks the base classes of a class, not its own name', () => {
    const found = classify('class Node(Base, metaclass=Meta):\n    pass\n');
    expect(of('type', found)).toEqual(['Base']);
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
