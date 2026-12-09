import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
// The driver ships as a static module next to the worker that imports it.
import { installDriver } from '../../public/workers/python-driver.mjs';

type Outcome = { ok: boolean; actual: unknown; error: string | null; stdout: string };
let run: (code: string, functionName: string, args: unknown[]) => Outcome;

// Runs the real driver in CPython (Pyodide under node), without a browser.
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }));
}, 60_000);

describe('python driver', () => {
  it('calls the declared function with the JSON args and returns its value', () => {
    const code = 'def two_sum(nums, target):\n    return [i for i, n in enumerate(nums) if target - n in nums]\n';
    expect(run(code, 'two_sum', [[2, 7, 11, 15], 9])).toEqual({ ok: true, actual: [0, 1], error: null, stdout: '' });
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
