import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
// The driver ships as a static module next to the worker that imports it.
import { CASE_OUTPUT_MAX_LENGTH } from '@ics-select/shared';
import { installDriver, OUTPUT_LIMIT, TRACE_LIMIT } from '../../public/workers/python-driver.mjs';

type Outcome = {
  ok: boolean; actual: unknown; error: string | null; violation: string | null;
  stdout: string; stderr: string; stdoutTruncated: boolean; stderrTruncated: boolean;
  line: number | null; trace: { line: number; name: string }[];
};
// What a case that wrote nothing and has no error line carries besides its result.
const QUIET = { stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false, line: null, trace: [] };
type DriverConstraints = {
  forbidden?: { kind: string; names: string[]; message: string }[];
  immutableArgs?: { index: number; name: string }[];
};
let run: (code: string, functionName: string, args: unknown[], constraints?: DriverConstraints | null) => Outcome;

// Runs the real driver in CPython (Pyodide under node), without a browser.
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }));
}, 60_000);

describe('python driver', () => {
  it('calls the declared function with the JSON args and returns its value', () => {
    const code = 'def two_sum(nums, target):\n    return [i for i, n in enumerate(nums) if target - n in nums]\n';
    expect(run(code, 'two_sum', [[2, 7, 11, 15], 9])).toEqual({ ok: true, actual: [0, 1], error: null, violation: null, ...QUIET });
  });

  it('maps Python values to JSON: None, bool, str, nested lists, tuples, string-keyed dicts', () => {
    const code = 'def f():\n    return [None, True, "a", (1, 2), {"k": [1.5]}]\n';
    expect(run(code, 'f', []).actual).toEqual([null, true, 'a', [1, 2], { k: [1.5] }]);
  });

  it('a returned tuple arrives as a list, at the top level and nested', () => {
    expect(run('def f():\n    return (1, 2)\n', 'f', []).actual).toEqual([1, 2]);
    expect(run('def f():\n    return ()\n', 'f', []).actual).toEqual([]);
    expect(run('def f():\n    return ((1, "a"), [(), (2,)])\n', 'f', []).actual).toEqual([[1, 'a'], [[], [2]]]);
    // Same value as the list form: the judge cannot tell them apart.
    expect(run('def f():\n    return [("a", "b"), ("c",)]\n', 'f', []).actual).toEqual(
      run('def f():\n    return [["a", "b"], ["c"]]\n', 'f', []).actual,
    );
  });

  it('a float with an integer value arrives as that number, and a bool stays a bool', () => {
    expect(run('def f():\n    return [2.0, 2, -0.0, 1.5, True, 1, False, 0]\n', 'f', []).actual).toEqual(
      [2, 2, -0, 1.5, true, 1, false, 0],
    );
  });

  it('captures what the code prints, apart from the return value', () => {
    const out = run('def f(x):\n    print("debug", x)\n    return x\n', 'f', [3]);
    expect(out).toMatchObject({ ok: true, actual: 3, stdout: 'debug 3\n' });
  });

  it('each case starts from a fresh module scope', () => {
    const code = 'seen = []\ndef f(x):\n    seen.append(x)\n    return len(seen)\n';
    expect(run(code, 'f', [1]).actual).toBe(1);
    expect(run(code, 'f', [2]).actual).toBe(1);
  });

  it('reports an exception with its type, message and line in the member code', () => {
    const out = run('def f(nums):\n    x = 1\n    return nums[99]\n', 'f', [[1]]);
    expect(out).toMatchObject({ ok: false, actual: null, error: 'IndexError: list index out of range (line 3)' });
  });

  it('keeps the output printed before the exception', () => {
    const out = run('def f():\n    print("before")\n    raise ValueError("boom")\n', 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'ValueError: boom (line 3)', stdout: 'before\n' });
  });

  it('reports a syntax error with its line', () => {
    expect(run('def f(x)\n    return x\n', 'f', [1]).error).toBe("SyntaxError: expected ':' (line 1)");
  });

  it('reports a missing function by name', () => {
    expect(run('def other():\n    return 1\n', 'two_sum', []).error).toBe("NameError: function 'two_sum' is not defined");
  });

  it('reports a wrong number of arguments', () => {
    expect(run('def f(a):\n    return a\n', 'f', [1, 2]).error).toMatch(/^TypeError: f\(\) takes 1 positional argument but 2 were given/);
  });

  it('reports a return value that cannot be serialized', () => {
    expect(run('def f():\n    return {1, 2}\n', 'f', []).error).toMatch(/^TypeError: return value of type 'set' cannot be serialized/);
    expect(run('def f():\n    return float("nan")\n', 'f', []).error).toMatch(/^TypeError: return value of type 'float' cannot be serialized/);
  });

  it('reports dict keys that are not strings, at any depth', () => {
    const message = "TypeError: return value has a dict key of type 'int'; dict keys must be strings";
    expect(run('def f():\n    return {1: "a", "1": "b"}\n', 'f', []).error).toBe(message);
    expect(run('def f():\n    return [{"ok": ({2: 3},)}]\n', 'f', []).error).toBe(message);
  });

  it('reports unbounded recursion and sys.exit as errors and keeps working', () => {
    expect(run('def f():\n    return f()\n', 'f', []).error).toMatch(/^RecursionError/);
    expect(run('import sys\ndef f():\n    sys.exit(3)\n', 'f', []).error).toMatch(/^SystemExit/);
    expect(run('def f():\n    return 1\n', 'f', []).actual).toBe(1);
  });
});

describe('python driver: output', () => {
  it('keeps as many characters of a stream as the judge allows a case', () => {
    expect(OUTPUT_LIMIT).toBe(CASE_OUTPUT_MAX_LENGTH);
  });

  it('captures the error stream apart from the standard output', () => {
    const code = 'import sys\ndef f(x):\n    print("out", x)\n    print("err", x, file=sys.stderr)\n    sys.stderr.write("raw")\n    return x\n';
    expect(run(code, 'f', [3])).toMatchObject({ ok: true, actual: 3, stdout: 'out 3\n', stderr: 'err 3\nraw', stdoutTruncated: false, stderrTruncated: false });
  });

  it('captures warnings and tracebacks the code prints itself', () => {
    const code = 'import traceback, warnings\ndef f():\n    warnings.warn("careful")\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        traceback.print_exc()\n    return 1\n';
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdout: '' });
    expect(out.stderr).toContain('UserWarning: careful');
    expect(out.stderr).toContain('ZeroDivisionError: division by zero');
  });

  it('output of one case does not reach the next', () => {
    const code = 'import sys\ndef f(x):\n    print(x)\n    print(x, file=sys.stderr)\n    return x\n';
    run(code, 'f', [1]);
    expect(run(code, 'f', [2])).toMatchObject({ stdout: '2\n', stderr: '2\n' });
  });

  it('keeps output up to the limit exactly and marks nothing', () => {
    const out = run(`def f():\n    print("x" * ${OUTPUT_LIMIT - 1})\n    return 1\n`, 'f', []);
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
    expect(out).toMatchObject({ ok: true, stdoutTruncated: false });
  });

  it('cuts each stream at the limit and marks it, keeping the first characters', () => {
    const code = `import sys\ndef f():\n    print("a" * 5 + "b" * ${OUTPUT_LIMIT})\n    sys.stderr.write("e" * ${OUTPUT_LIMIT + 1})\n    return 1\n`;
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdoutTruncated: true, stderrTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
    expect(out.stdout.startsWith('aaaaab')).toBe(true);
    expect(out.stderr).toBe('e'.repeat(OUTPUT_LIMIT));
  });

  it('a long print loop keeps only the first characters and still returns', () => {
    const out = run('def f(n):\n    for i in range(n):\n        print("line", i)\n    return n\n', 'f', [300_000]);
    expect(out).toMatchObject({ ok: true, actual: 300_000, stdoutTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
    expect(out.stdout.startsWith('line 0\nline 1\n')).toBe(true);
  });

  it('keeps the truncated output of a case that then fails', () => {
    const out = run(`def f():\n    print("x" * ${OUTPUT_LIMIT * 2})\n    raise ValueError("boom")\n`, 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'ValueError: boom (line 3)', stdoutTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
  });
});

describe('python driver: where an error points', () => {
  it('gives the line of the member code and the call that raised', () => {
    const out = run('def f(nums):\n    x = 1\n    return nums[99]\n', 'f', [[1]]);
    expect(out).toMatchObject({ error: 'IndexError: list index out of range (line 3)', line: 3, trace: [{ line: 3, name: 'f' }] });
  });

  it('lists the calls in the member code, outermost first, without the driver', () => {
    const code = 'def helper(xs):\n    return xs[5]\n\ndef f(xs):\n    total = 0\n    return helper(xs)\n';
    expect(run(code, 'f', [[1]])).toMatchObject({
      error: 'IndexError: list index out of range (line 2)',
      line: 2,
      trace: [{ line: 6, name: 'f' }, { line: 2, name: 'helper' }],
    });
  });

  it('an error raised inside a library points at the member line that called it', () => {
    const out = run('import json\ndef f(text):\n    return json.loads(text)\n', 'f', ['{']);
    expect(out.error).toMatch(/^json\.decoder\.JSONDecodeError: .* \(line 3\)$/);
    expect(out).toMatchObject({ line: 3, trace: [{ line: 3, name: 'f' }] });
  });

  it('an error at the top level of the code is reported in <module>', () => {
    const out = run('limit = 10\nvalue = undefined_name\ndef f():\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ error: "NameError: name 'undefined_name' is not defined (line 2)", line: 2, trace: [{ line: 2, name: '<module>' }] });
  });

  it('a syntax error has its line and no calls, including an indentation error', () => {
    expect(run('def f(x)\n    return x\n', 'f', [1])).toMatchObject({ line: 1, trace: [] });
    const out = run('def f(x):\n    y = 1\n      return y\n', 'f', [1]);
    expect(out.error).toBe('IndentationError: unexpected indent (line 3)');
    expect(out).toMatchObject({ line: 3, trace: [] });
  });

  it('an error with no line in the member code has none', () => {
    expect(run('def other():\n    return 1\n', 'f', [])).toMatchObject({ error: "NameError: function 'f' is not defined", line: null, trace: [] });
    expect(run('def f(a):\n    return a\n', 'f', [1, 2])).toMatchObject({ line: null, trace: [] });
  });

  it('deep recursion reports the calls closest to the error', () => {
    const out = run('def f(n):\n    return f(n + 1)\n', 'f', [0]);
    expect(out.error).toMatch(/^RecursionError/);
    expect(out.line).toBe(2);
    expect(out.trace).toEqual(Array.from({ length: TRACE_LIMIT }, () => ({ line: 2, name: 'f' })));
  });

  it('a forbidden construct carries its line; a changed argument has none', () => {
    const rules: DriverConstraints = { forbidden: [{ kind: 'operator', names: ['Div'], message: 'No division.' }] };
    expect(run('def f(a):\n    b = a\n    return b / 2\n', 'f', [4], rules)).toMatchObject({ violation: 'No division. (line 3)', line: 3, trace: [] });
    const protect: DriverConstraints = { immutableArgs: [{ index: 0, name: 'nums' }] };
    expect(run('def f(nums):\n    nums.clear()\n    return 0\n', 'f', [[1]], protect)).toMatchObject({ line: null, trace: [] });
  });
});

describe('python driver: forbidden constructs', () => {
  const NO_DIVISION = 'This problem does not allow the division operator.';
  const NO_DETOUR = 'This problem does not allow dividing through helper functions.';
  const rules: DriverConstraints = {
    forbidden: [
      { kind: 'operator', names: ['Div', 'FloorDiv'], message: NO_DIVISION },
      { kind: 'call', names: ['eval', 'exec', '__import__', 'truediv', 'floordiv', 'divmod'], message: NO_DETOUR },
      { kind: 'import', names: ['operator'], message: NO_DETOUR },
      { kind: 'attribute', names: ['__truediv__', '__floordiv__'], message: NO_DETOUR },
    ],
  };
  // Prints before anything else, so an empty stdout means the code never ran.
  const violating = (body: string) => `print("ran")\ndef f(a, b):\n${body}\n`;
  const violation = (body: string) => {
    const out = run(violating(body), 'f', [6, 3], rules);
    expect(out).toMatchObject({ ok: false, actual: null, error: null, stdout: '' });
    return out.violation;
  };

  it('reports a forbidden binary operator with the rule message and the line, without running the code', () => {
    expect(violation('    return a / b')).toBe(`${NO_DIVISION} (line 3)`);
    expect(violation('    return a // b')).toBe(`${NO_DIVISION} (line 3)`);
  });

  it('reports a forbidden augmented assignment', () => {
    expect(violation('    a /= b\n    return a')).toBe(`${NO_DIVISION} (line 3)`);
    expect(violation('    a //= b\n    return a')).toBe(`${NO_DIVISION} (line 3)`);
  });

  it('reports a forbidden unary operator when the rule names it', () => {
    const noMinus: DriverConstraints = { forbidden: [{ kind: 'operator', names: ['Sub', 'USub'], message: 'No minus.' }] };
    expect(run('def f(a):\n    return -a\n', 'f', [1], noMinus).violation).toBe('No minus. (line 2)');
    expect(run('def f(a):\n    return +a\n', 'f', [1], noMinus)).toMatchObject({ ok: true, actual: 1, violation: null });
  });

  it('reports a forbidden call, by plain name or as a method of a module', () => {
    expect(violation('    return eval("a * b")')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    return divmod(a, b)[0]')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    return __import__("math").prod([a, b])')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    return op.truediv(a, b)')).toBe(`${NO_DETOUR} (line 3)`);
  });

  it('reports a forbidden import in every import form', () => {
    for (const statement of ['import operator', 'import operator as op', 'from operator import mul', 'import os, operator']) {
      expect(run(`${statement}\ndef f(a, b):\n    return a\n`, 'f', [6, 3], rules).violation).toBe(`${NO_DETOUR} (line 1)`);
    }
    const noOs: DriverConstraints = { forbidden: [{ kind: 'import', names: ['os'], message: 'No os.' }] };
    expect(run('import os.path\ndef f():\n    return 1\n', 'f', [], noOs).violation).toBe('No os. (line 1)');
    expect(run('from os.path import join\ndef f():\n    return 1\n', 'f', [], noOs).violation).toBe('No os. (line 1)');
  });

  it('reports a forbidden dunder, accessed as an attribute or named in a string', () => {
    expect(violation('    return a.__truediv__(b)')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    return int.__floordiv__(a, b)')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    return getattr(a, "__truediv__")(b)')).toBe(`${NO_DETOUR} (line 3)`);
  });

  it('reports the first violation by position when several rules are broken', () => {
    expect(violation('    x = a.__truediv__(b)\n    return a / b')).toBe(`${NO_DETOUR} (line 3)`);
    expect(violation('    x = a / b\n    return a.__truediv__(b)')).toBe(`${NO_DIVISION} (line 3)`);
  });

  it('finds a forbidden construct anywhere in the code, not only in the declared function', () => {
    const code = 'def helper(a, b):\n    return a / b\n\ndef f(a, b):\n    return helper(a, b)\n';
    expect(run(code, 'f', [6, 3], rules).violation).toBe(`${NO_DIVISION} (line 2)`);
  });

  it('a solution that respects the rules runs and returns its value', () => {
    const code = 'import math\ndef f(a, b):\n    total = sum([a, b])\n    print("ran")\n    return total * b - a % b\n';
    expect(run(code, 'f', [6, 4], rules)).toEqual({ ok: true, actual: 38, error: null, violation: null, ...QUIET, stdout: 'ran\n' });
  });

  it('a variable named like a forbidden call is not a call', () => {
    const noSum: DriverConstraints = { forbidden: [{ kind: 'call', names: ['sum'], message: 'No sum.' }] };
    const code = 'def f(xs):\n    sum = 0\n    for x in xs:\n        sum += x\n    return sum\n';
    expect(run(code, 'f', [[1, 2, 3]], noSum)).toMatchObject({ ok: true, actual: 6, violation: null });
    expect(run('def f(xs):\n    return sum(xs)\n', 'f', [[1, 2, 3]], noSum).violation).toBe('No sum. (line 2)');
  });

  it('a syntax error is still reported as an error, with or without rules', () => {
    const broken = 'def f(a, b)\n    return a / b\n';
    const expected = { ok: false, actual: null, error: "SyntaxError: expected ':' (line 1)", violation: null, ...QUIET, line: 1 };
    expect(run(broken, 'f', [6, 3], rules)).toEqual(expected);
    expect(run(broken, 'f', [6, 3])).toEqual(expected);
  });

  it('a problem without rules accepts any construct', () => {
    const code = 'def f(a, b):\n    return a // b\n';
    expect(run(code, 'f', [6, 3])).toMatchObject({ ok: true, actual: 2, violation: null });
    expect(run(code, 'f', [6, 3], null)).toMatchObject({ ok: true, actual: 2 });
    expect(run(code, 'f', [6, 3], { forbidden: [] })).toMatchObject({ ok: true, actual: 2 });
  });
});

describe('python driver: arguments that must not be modified', () => {
  const protectNums: DriverConstraints = { immutableArgs: [{ index: 0, name: 'nums' }] };
  const MESSAGE = "This problem does not allow modifying the argument 'nums'.";

  it('reports a function that changes a protected argument in place, even with the right return value', () => {
    const out = run('def f(nums, k):\n    print("ran")\n    nums.sort()\n    return nums[k]\n', 'f', [[3, 1, 2], 0], protectNums);
    expect(out).toEqual({ ok: false, actual: null, error: null, violation: MESSAGE, ...QUIET, stdout: 'ran\n' });
  });

  it('detects a change inside a nested value', () => {
    const out = run('def f(nums, k):\n    nums[1][0] = k\n    return 0\n', 'f', [[[1], [2]], 9], protectNums);
    expect(out.violation).toBe(MESSAGE);
  });

  it('a function that works on a copy passes', () => {
    const out = run('def f(nums, k):\n    ordered = sorted(nums)\n    return ordered[k]\n', 'f', [[3, 1, 2], 0], protectNums);
    expect(out).toEqual({ ok: true, actual: 1, error: null, violation: null, ...QUIET });
  });

  it('changing an argument that is not protected is allowed', () => {
    const out = run('def f(nums, extra):\n    extra.append(1)\n    return len(extra)\n', 'f', [[1], []], protectNums);
    expect(out).toMatchObject({ ok: true, actual: 1, violation: null });
  });

  it('restoring the original content before returning is not a modification', () => {
    const out = run('def f(nums, k):\n    nums.append(k)\n    nums.pop()\n    return len(nums)\n', 'f', [[1, 2], 5], protectNums);
    expect(out).toMatchObject({ ok: true, actual: 2, violation: null });
  });

  it('an exception is reported as an error even if the argument was already changed', () => {
    const out = run('def f(nums, k):\n    nums.clear()\n    raise ValueError("boom")\n', 'f', [[1], 0], protectNums);
    expect(out).toMatchObject({ ok: false, error: 'ValueError: boom (line 3)', violation: null });
  });

  it('a forbidden construct is reported before the function is called', () => {
    const both: DriverConstraints = { ...protectNums, forbidden: [{ kind: 'call', names: ['sorted'], message: 'No sorted.' }] };
    const out = run('def f(nums, k):\n    nums.clear()\n    return sorted(nums)\n', 'f', [[1], 0], both);
    expect(out.violation).toBe('No sorted. (line 3)');
  });
});
