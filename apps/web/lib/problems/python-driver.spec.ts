import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadPyodide } from 'pyodide';
// The driver ships as a static module next to the worker that imports it.
import { CASE_OUTPUT_MAX_LENGTH } from '@ics-select/shared';
import { installDriver, NAME_LIMIT, OUTPUT_LIMIT, TRACE_LIMIT } from '../../public/workers/python-driver.mjs';

type Outcome = {
  ok: boolean; actual: unknown; error: string | null; violation: string | null;
  stdout: string; stderr: string; stdoutTruncated: boolean; stderrTruncated: boolean; outputUnavailable: boolean;
  line: number | null; trace: { line: number; name: string }[];
};
// What a case that wrote nothing and has no error line carries besides its result.
const QUIET = {
  stdout: '', stderr: '', stdoutTruncated: false, stderrTruncated: false, outputUnavailable: false, line: null, trace: [],
};
// What the driver handed over while cases ran, in order. Tests that read it empty it first.
const forwarded: { stream: string; text: string; full: boolean }[] = [];
const forwardedText = (stream: string) => forwarded.filter((c) => c.stream === stream).map((c) => c.text).join('');
type DriverConstraints = {
  forbidden?: { kind: string; names: string[]; message: string }[];
  immutableArgs?: { index: number; name: string }[];
};
let run: (code: string, functionName: string, args: unknown[], constraints?: DriverConstraints | null) => Outcome;

// Runs the real driver in CPython (Pyodide under node), without a browser.
beforeAll(async () => {
  const indexURL = `${dirname(createRequire(import.meta.url).resolve('pyodide/package.json'))}/`;
  run = installDriver(await loadPyodide({ indexURL }), {
    onOutput: (stream: string, text: string, full: boolean) => void forwarded.push({ stream, text, full }),
  });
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

  it('counts the limit in UTF-16 code units and never cuts inside a character', () => {
    // 1 + 15,000 two-unit characters is 30,001 units: the cut leaves 1 + 9,999 of them.
    const out = run('def f():\n    print("a" + "\\U0001F600" * 15000, end="")\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ ok: true, stdoutTruncated: true });
    expect(out.stdout).toBe(`a${'\u{1F600}'.repeat(9_999)}`);
    expect(out.stdout.length).toBe(OUTPUT_LIMIT - 1);
    // Within the limit in code units: kept whole and not marked.
    const fits = run('def f():\n    print("\\U0001F600" * 10000, end="")\n    return 1\n', 'f', []);
    expect(fits).toMatchObject({ stdoutTruncated: false });
    expect(fits.stdout).toBe('\u{1F600}'.repeat(10_000));
    // One character more does not fit.
    const over = run('def f():\n    print("\\U0001F600" * 10000 + "b", end="")\n    return 1\n', 'f', []);
    expect(over).toMatchObject({ stdoutTruncated: true });
    expect(over.stdout).toBe('\u{1F600}'.repeat(10_000));
  });

  it('a million prints in one case stay close to what printing costs without a limit', () => {
    const started = performance.now();
    const out = run('def f():\n    for i in range(1_000_000):\n        print(i)\n    return 1\n', 'f', []);
    const elapsed = performance.now() - started;
    expect(out).toMatchObject({ ok: true, actual: 1, stdoutTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
    // About 0.3 s on a development machine; the bound leaves room for a slow one.
    expect(elapsed).toBeLessThan(3_000);
  });

  it('writing after the limit behaves like a text stream', () => {
    const code = [
      'import sys',
      'def f():',
      `    print("x" * ${OUTPUT_LIMIT + 5})`,
      '    kept = sys.stdout.write("more")',
      '    sys.stdout.flush()',
      '    print("lone \\ud800 surrogate")',
      '    try:',
      '        sys.stdout.write(5)',
      '    except TypeError as exc:',
      '        return [kept, str(exc)]',
      '    return [kept, None]',
    ].join('\n');
    const out = run(code, 'f', []);
    expect(out.ok).toBe(true);
    expect((out.actual as unknown[])[0]).toBe(4);
    expect((out.actual as unknown[])[1]).toMatch(/must be str, not int/);
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
  });

  it('refuses to write something that is not text, before the limit too', () => {
    const out = run('import sys\ndef f():\n    sys.stdout.write(5)\n', 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'TypeError: write() argument must be str, not int (line 3)', line: 3 });
  });

  it('logging keeps writing to the case that is running, across cases', () => {
    const code = 'import logging\ndef f(x):\n    logging.warning("case %s", x)\n    return x\n';
    // The handler is created by the first call and stays bound to the stream it found.
    expect(run(code, 'f', [1])).toMatchObject({ ok: true, stderr: 'WARNING:root:case 1\n' });
    expect(run(code, 'f', [2])).toMatchObject({ ok: true, stderr: 'WARNING:root:case 2\n' });
    // A later run: other code, same interpreter.
    const later = 'import logging\ndef g(x):\n    logging.error("again %s", x)\n    return x\n';
    expect(run(later, 'g', [3])).toMatchObject({ ok: true, stderr: 'ERROR:root:again 3\n' });
    expect(run(later, 'g', [4])).toMatchObject({ ok: true, stderr: 'ERROR:root:again 4\n' });
  });

  it('a stream kept by the code from an earlier case writes to the case that is running', () => {
    const code = 'import sys, builtins\ndef f(x):\n    if not hasattr(builtins, "kept"):\n        builtins.kept = sys.stdout\n    builtins.kept.write(f"via kept {x}\\n")\n    return x\n';
    expect(run(code, 'f', [1]).stdout).toBe('via kept 1\n');
    expect(run(code, 'f', [2]).stdout).toBe('via kept 2\n');
    run('import builtins\ndef f():\n    del builtins.kept\n', 'f', []);
  });

  it('a stream the code replaced is back for the next case', () => {
    expect(run('import sys, io\ndef f():\n    sys.stdout = io.StringIO()\n    print("lost")\n    sys.stderr = None\n    return 1\n', 'f', [])).toMatchObject({
      ok: true, actual: 1, stdout: '',
    });
    expect(run('import sys\ndef f():\n    print("o")\n    print("e", file=sys.stderr)\n    return 2\n', 'f', [])).toMatchObject({
      ok: true, stdout: 'o\n', stderr: 'e\n',
    });
  });

  it('keeps the truncated output of a case that then fails', () => {
    const out = run(`def f():\n    print("x" * ${OUTPUT_LIMIT * 2})\n    raise ValueError("boom")\n`, 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'ValueError: boom (line 3)', stdoutTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
  });
});

describe('python driver: numbers of a custom case', () => {
  const kind = 'def f(*xs):\n    return [[type(x).__name__, repr(x)] for x in xs]\n';

  it('a float from 1e21 up arrives as the same float', () => {
    expect(run(kind, 'f', [1e21, -2.5e30, 1.2345678901234567e21, 1e300]).actual).toEqual([
      ['float', '1e+21'], ['float', '-2.5e+30'], ['float', '1.2345678901234568e+21'], ['float', '1e+300'],
    ]);
    // The same value: Python prints the shortest digits that read back as it.
    expect(Number('1.2345678901234568e+21')).toBe(1.2345678901234567e21);
  });

  it('fractions and whole numbers within the safe integers arrive with their value', () => {
    expect(run(kind, 'f', [0.1, 1e-300, 123456789.125, 2.0, 1e15, -1e-400]).actual).toEqual([
      ['float', '0.1'], ['float', '1e-300'], ['float', '123456789.125'], ['int', '2'], ['int', '1000000000000000'], ['int', '0'],
    ]);
  });

  it('a whole number between the safe integers and 1e21 would arrive as an integer with other digits', () => {
    // The reason the custom case refuses these before running.
    expect(run(kind, 'f', [1.2345678901234567e20]).actual).toEqual([['int', '123456789012345670000']]);
    expect(BigInt(1.2345678901234567e20)).not.toBe(123456789012345670000n);
  });
});

describe('python driver: the streams behave as text streams', () => {
  // What each piece of code returns and prints. The first rows give the same
  // on a driver that captures with io.StringIO; the last three are what a
  // terminal gives.
  it.each([
    ["print to sys.stdout by name", "import sys\ndef f():\n    print(\"a\", 1, file=sys.stdout)\n    return 1\n", 1, "a 1\n"],
    ["print with end and flush", "def f():\n    print(\"a\", end=\"\", flush=True)\n    print(\"b\", sep=\"-\", end=\"!\\n\")\n    return 1\n", 1, "ab!\n"],
    ["writelines", "import sys\ndef f():\n    sys.stdout.writelines([\"a\\n\", \"b\", \"c\\n\"])\n    return 1\n", 1, "a\nbc\n"],
    ["empty writes", "import sys\ndef f():\n    total = 0\n    for _ in range(200000):\n        total += sys.stdout.write(\"\")\n    sys.stdout.write(\"a\")\n    return total\n", 0, "a"],
    ["write returns the length", "import sys\ndef f():\n    return sys.stdout.write(\"abc\")\n", 3, "abc"],
    ["a str subclass", "import sys\nfrom enum import Enum\nclass Color(str, Enum):\n    RED = \"red\"\nclass Name(str):\n    pass\ndef f():\n    sys.stdout.write(Color.RED)\n    sys.stdout.write(Name(\"|ana\\n\"))\n    print(Name(\"x\"), Color.RED.value)\n    return 1\n", 1, "red|ana\nx red\n"],
    ["redirect_stdout inside the code", "import contextlib, io\ndef f():\n    print(\"before\")\n    buf = io.StringIO()\n    with contextlib.redirect_stdout(buf):\n        print(\"inside\")\n    print(\"after\", buf.getvalue().strip())\n    return 1\n", 1, "before\nafter inside\n"],
    ["logging to sys.stdout", "import logging, sys\ndef f():\n    log = logging.getLogger(\"compat-a\")\n    log.propagate = False\n    handler = logging.StreamHandler(sys.stdout)\n    log.addHandler(handler)\n    log.warning(\"careful %s\", 1)\n    log.removeHandler(handler)\n    return 1\n", 1, "careful 1\n"],
    ["traceback.print_exc to stdout", "import sys, traceback\ndef f():\n    try:\n        raise ValueError(\"boom\")\n    except ValueError:\n        traceback.print_exc(file=sys.stdout)\n    return 1\n", 1, "Traceback (most recent call last):\n  File \"solution.py\", line 4, in f\nValueError: boom\n"],
    ["pprint", "from pprint import pprint\ndef f():\n    pprint({\"b\": [1, 2], \"a\": {\"k\": None}})\n    return 1\n", 1, "{'a': {'k': None}, 'b': [1, 2]}\n"],
    ["isatty", "import sys\ndef f():\n    return [sys.stdout.isatty(), sys.stderr.isatty()]\n", [false, false], ""],
    ["stream as a context manager", "import sys\ndef f():\n    with sys.stdout as out:\n        out.write(\"in\\n\")\n    return 1\n", 1, "in\n"],
    ["what a text stream answers", "import io, sys\ndef f():\n    out = sys.stdout\n    try:\n        out.fileno()\n        fileno = \"number\"\n    except io.UnsupportedOperation:\n        fileno = \"unsupported\"\n    return [out.writable(), out.readable(), out.seekable(), out.closed, fileno, isinstance(out, io.TextIOBase), out.flush() is None]\n", [true, false, false, false, "unsupported", true, true], ""],
    ["print of many kinds", "def f():\n    print(1, 2.5, None, True, [1, \"a\"], {\"k\": (1, 2)}, sep=\", \")\n    print()\n    print(\"tab\\tand unicode \\u00e7\\u00e3o \\U0001F600\")\n    return 1\n", 1, "1, 2.5, None, True, [1, 'a'], {'k': (1, 2)}\n\ntab\tand unicode \u00e7\u00e3o \ud83d\ude00\n"],
    ["sys.stdout.write of an int fails", "import sys\ndef f():\n    try:\n        sys.stdout.write(5)\n    except TypeError:\n        return \"TypeError\"\n    return \"no error\"\n", "TypeError", ""],
    ["print to stderr leaves stdout alone", "import sys\ndef f():\n    print(\"e\", file=sys.stderr)\n    print(\"o\")\n    return 1\n", 1, "o\n"],
  ] as [string, string, unknown, string][])('%s', (_label, code, actual, stdout) => {
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, actual, error: null, stdout });
  });

  it('warnings and uncaught-traceback helpers write to the error stream', () => {
    const out = run('import warnings, traceback\ndef f():\n    warnings.warn("old call")\n    try:\n        raise KeyError("k")\n    except KeyError:\n        traceback.print_exc()\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdout: '' });
    expect(out.stderr).toContain('UserWarning: old call');
    expect(out.stderr).toContain("KeyError: 'k'");
  });

  it('logging.basicConfig bound to the stream writes to every case', () => {
    const code = 'import logging, sys\ndef f(x):\n    logging.basicConfig(stream=sys.stdout, force=True, format="%(message)s")\n    logging.warning("case %s", x)\n    return x\n';
    expect(run(code, 'f', [1]).stdout).toBe('case 1\n');
    expect(run(code, 'f', [2]).stdout).toBe('case 2\n');
    run('import logging\ndef f():\n    logging.basicConfig(force=True)\n    return 1\n', 'f', []);
  });

  it('a subclass of str counts toward the limit as the text it holds', () => {
    const code = `import sys\nclass Name(str):\n    pass\ndef f():\n    sys.stdout.write(Name("x" * ${OUTPUT_LIMIT + 5}))\n    return 1\n`;
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, stdoutTruncated: true });
    expect(out.stdout).toBe('x'.repeat(OUTPUT_LIMIT));
  });
});

describe('python driver: a write function kept from an earlier case', () => {
  it('writes nothing and changes nothing in the case that is running', () => {
    const first = `import sys, builtins\ndef f():\n    builtins.w = sys.stdout.write\n    print("x" * ${OUTPUT_LIMIT + 1})\n    return 1\n`;
    expect(run(first, 'f', [])).toMatchObject({ ok: true, stdoutTruncated: true });
    forwarded.length = 0;
    const second = 'import builtins\ndef f():\n    print("before")\n    n = builtins.w("stale\\n")\n    print("after")\n    return n\n';
    expect(run(second, 'f', [])).toEqual({ ok: true, actual: 6, error: null, violation: null, ...QUIET, stdout: 'before\nafter\n' });
    expect(forwardedText('stdout')).toBe('before\nafter\n');
  });

  it('the same for one kept from a case that did not fill its stream', () => {
    const first = 'import sys, builtins\ndef f():\n    builtins.w = sys.stdout.write\n    builtins.e = sys.stderr.write\n    print("one")\n    return 1\n';
    expect(run(first, 'f', [])).toMatchObject({ ok: true, stdout: 'one\n' });
    forwarded.length = 0;
    const second = 'import builtins\ndef f():\n    print("before")\n    builtins.w("stale\\n")\n    builtins.w("")\n    builtins.e("stale\\n")\n    print("after")\n    return 1\n';
    expect(run(second, 'f', [])).toEqual({ ok: true, actual: 1, error: null, violation: null, ...QUIET, stdout: 'before\nafter\n' });
    expect(forwarded.map((c) => c.text)).toEqual(['before\n', 'after\n']);
    run('import builtins\ndef f():\n    del builtins.w, builtins.e\n', 'f', []);
  });

  it('a write function kept after the stream filled costs little to call', () => {
    const code = `import sys\ndef f():\n    w = sys.stdout.write\n    for i in range(1_000_000):\n        w("line\\n")\n    return 1\n`;
    const started = performance.now();
    const out = run(code, 'f', []);
    const elapsed = performance.now() - started;
    expect(out).toMatchObject({ ok: true, stdoutTruncated: true });
    // About 0.1 s on a development machine.
    expect(elapsed).toBeLessThan(2_000);
  });
});

describe('python driver: output handed over while a case runs', () => {
  it('hands over what a short case wrote, as it is written, per stream', () => {
    forwarded.length = 0;
    const out = run('import sys\ndef f():\n    print("a", 1)\n    print("warn", file=sys.stderr)\n    print("b")\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ stdout: 'a 1\nb\n', stderr: 'warn\n' });
    expect(forwardedText('stdout')).toBe('a 1\nb\n');
    expect(forwardedText('stderr')).toBe('warn\n');
    // One piece per line, handed over when the line ends.
    expect(forwarded.filter((c) => c.stream === 'stdout').map((c) => c.text)).toEqual(['a 1\n', 'b\n']);
    expect(forwarded.every((c) => c.full === false)).toBe(true);
  });

  it('hands over nothing for a case that writes nothing', () => {
    forwarded.length = 0;
    run('def f():\n    return 1\n', 'f', []);
    expect(forwarded).toEqual([]);
  });

  it('a long loop is handed over up to the limit and no further, and the last piece says the stream is full', () => {
    forwarded.length = 0;
    const out = run('def f():\n    for i in range(200_000):\n        print("line", i)\n    return 1\n', 'f', []);
    expect(out.stdoutTruncated).toBe(true);
    expect(forwardedText('stdout')).toBe(out.stdout);
    // At most one piece per line that fits, and one that says it is full.
    expect(forwarded.length).toBeLessThan(OUTPUT_LIMIT / 7 + 2);
    expect(forwarded.map((c) => c.full).lastIndexOf(false)).toBe(forwarded.length - 2);
    expect(forwarded.at(-1)).toMatchObject({ stream: 'stdout', full: true });
  });

  it('every line is handed over as it ends: a case that stops later has shown all of them', () => {
    forwarded.length = 0;
    // What is handed over by the time the loop would start is all 100 lines.
    run('def f():\n    for i in range(100):\n        print(i)\n    return len([c for c in range(10)])\n', 'f', []);
    const lines = Array.from({ length: 100 }, (_, i) => `${i}\n`);
    expect(forwarded.map((c) => c.text)).toEqual(lines);
  });

  it('text that does not end a line is handed over by size', () => {
    forwarded.length = 0;
    const out = run('import sys\ndef f():\n    for i in range(300):\n        sys.stdout.write("abcdefghij")\n    return 1\n', 'f', []);
    expect(out.stdout).toHaveLength(3_000);
    // 1,000 characters at a time; what is left stays with the result of the case.
    expect(forwarded.map((c) => c.text.length)).toEqual([1_000, 1_000, 1_000]);
  });

  it.each(['stdout', 'stderr'])('says that %s is full when it fills, even with nothing left to hand over', (stream) => {
    forwarded.length = 0;
    const target = stream === 'stdout' ? 'sys.stdout' : 'sys.stderr';
    const out = run(`import sys\ndef f():\n    for i in range(${OUTPUT_LIMIT}):\n        print("x", file=${target})\n    return 1\n`, 'f', []);
    expect(out[stream === 'stdout' ? 'stdoutTruncated' : 'stderrTruncated']).toBe(true);
    expect(forwarded.every((c) => c.stream === stream)).toBe(true);
    expect(forwarded.filter((c) => c.full)).toEqual([{ stream, text: '', full: true }]);
    expect(forwarded.at(-1)?.full).toBe(true);
    expect(forwardedText(stream)).toBe('x\n'.repeat(OUTPUT_LIMIT / 2));
  });

  it('what was written before an error is handed over', () => {
    forwarded.length = 0;
    run('def f():\n    print("before")\n    raise ValueError("boom")\n', 'f', []);
    expect(forwardedText('stdout')).toBe('before\n');
  });

  it('nothing is handed over for code that is refused before it runs', () => {
    forwarded.length = 0;
    const rules: DriverConstraints = { forbidden: [{ kind: 'operator', names: ['Div'], message: 'No division.' }] };
    run('print("ran")\ndef f(a):\n    return a / 2\n', 'f', [4], rules);
    expect(forwarded).toEqual([]);
  });
});

describe('python driver: a case that reaches into its output streams', () => {
  // After each of these the next case must capture as usual.
  const expectNextCaseCaptures = () => {
    const next = run('import sys\ndef f():\n    print("out")\n    print("err", file=sys.stderr)\n    return 7\n', 'f', []);
    expect(next).toEqual({ ok: true, actual: 7, error: null, violation: null, ...QUIET, stdout: 'out\n', stderr: 'err\n' });
  };
  const noDriverInside = (out: Outcome) => {
    expect(`${out.error} ${out.stdout} ${out.stderr}`).not.toMatch(/__ics|<exec>|IcsStream\b.*line \d+, in/);
  };

  it('reading an attribute the stream does not have is an error on the line that used it', () => {
    const out = run('import sys\ndef f():\n    print("before")\n    sys.stdout.parts.append(5)\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ ok: false, actual: null, line: 4, stdout: 'before\n', outputUnavailable: false });
    expect(out.error).toMatch(/^AttributeError: .* \(line 4\)$/);
    noDriverInside(out);
    expectNextCaseCaptures();
  });

  it('an attribute set on the stream changes nothing and is gone for the next case', () => {
    for (const statement of ['sys.stdout.text = None', 'sys.stdout.limit = 10**9', 'sys.stdout.flush = None']) {
      const out = run(`import sys\ndef f():\n    print("before")\n    ${statement}\n    print("after")\n    return 1\n`, 'f', []);
      expect(out).toMatchObject({ ok: true, actual: 1, stdout: 'before\nafter\n', outputUnavailable: false });
      expectNextCaseCaptures();
    }
    const probe = 'import sys\ndef f():\n    print("x", flush=True)\n    return [hasattr(sys.stdout, "text"), hasattr(sys.stdout, "limit")]\n';
    expect(run(probe, 'f', [])).toMatchObject({ ok: true, actual: [false, false], stdout: 'x\n' });
  });

  it('the limit holds for code that tried to raise it', () => {
    const code = `import sys\ndef f():\n    try:\n        sys.stdout.limit = 10**9\n    except AttributeError:\n        pass\n    print("x" * ${OUTPUT_LIMIT * 3})\n    return 1\n`;
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdoutTruncated: true });
    expect(out.stdout).toHaveLength(OUTPUT_LIMIT);
    expectNextCaseCaptures();
  });

  it('a write method put on the class lasts for that case only', () => {
    const out = run('import sys\ndef f():\n    type(sys.stdout).write = lambda s, t: 0\n    type(sys.stdout).extra = 1\n    print("unseen")\n    return 1\n', 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdout: '', outputUnavailable: false });
    expectNextCaseCaptures();
    expect(run('import sys\ndef f():\n    return hasattr(sys.stdout, "extra")\n', 'f', []).actual).toBe(false);
  });

  it('a write put on the stream itself lasts for that case only', () => {
    const out = run('import sys\ndef f():\n    sys.stdout.write = None\n    print("x")\n', 'f', []);
    expect(out).toMatchObject({ ok: false, error: "TypeError: 'NoneType' object is not callable (line 4)" });
    noDriverInside(out);
    expectNextCaseCaptures();
  });

  it('methods of the class that were replaced or removed are back for the next case', () => {
    run('import sys\ndef f():\n    cls = type(sys.stdout)\n    del cls.flush\n    cls.isatty = lambda self: True\n    return 1\n', 'f', []);
    const out = run('import sys\ndef f():\n    print("x", flush=True)\n    return sys.stdout.isatty()\n', 'f', []);
    expect(out).toMatchObject({ ok: true, actual: false, stdout: 'x\n' });
  });

  it('a stream turned into another class is replaced for the next case', () => {
    const code = 'import sys\ndef f():\n    base = type(sys.stdout)\n    class Other(base):\n        __slots__ = ()\n        def flush(self):\n            raise RuntimeError("no")\n    sys.stdout.__class__ = Other\n    return 1\n';
    expect(run(code, 'f', [])).toMatchObject({ ok: true, actual: 1 });
    expectNextCaseCaptures();
    expect(run('def f():\n    print("x", flush=True)\n    return 1\n', 'f', [])).toMatchObject({ ok: true, stdout: 'x\n' });
  });

  it('text kept for the case that was replaced by something else is reported as unavailable, and the result stands', () => {
    // Reaches the list the capture keeps and puts a number in it.
    const code = [
      'import sys',
      'def f():',
      '    print("before")',
      '    for cell in sys.stdout.write.__closure__:',
      '        kept = getattr(cell.cell_contents, "__self__", None)',
      '        if isinstance(kept, list):',
      '            kept.append(5)',
      '    return 42',
    ].join('\n');
    const out = run(code, 'f', []);
    expect(out).toEqual({ ok: true, actual: 42, error: null, violation: null, ...QUIET, outputUnavailable: true });
    expectNextCaseCaptures();
  });

  it('the limit is applied again when the output is read', () => {
    // Raises the room the capture believes it has left, then prints three times the limit.
    const code = [
      'import sys',
      'def f():',
      '    for cell in sys.stdout.write.__closure__:',
      '        if type(cell.cell_contents) is int and cell.cell_contents == ' + OUTPUT_LIMIT + ':',
      '            cell.cell_contents = 10**9',
      `    print("y" * ${OUTPUT_LIMIT * 3})`,
      '    return 1',
    ].join('\n');
    forwarded.length = 0;
    const out = run(code, 'f', []);
    expect(out).toMatchObject({ ok: true, actual: 1, stdoutTruncated: true, outputUnavailable: false });
    expect(out.stdout).toBe('y'.repeat(OUTPUT_LIMIT));
    expectNextCaseCaptures();
  });

  it('closing what a full stream writes to does not reach the next case', () => {
    const code = `import sys\ndef f():\n    print("x" * ${OUTPUT_LIMIT + 1})\n    sys.stdout.write.__self__.close()\n    return 1\n`;
    expect(run(code, 'f', [])).toMatchObject({ ok: true, actual: 1, stdoutTruncated: true });
    const next = run(`def f():\n    print("z" * ${OUTPUT_LIMIT + 1})\n    print("more")\n    return 2\n`, 'f', []);
    expect(next).toMatchObject({ ok: true, actual: 2, stdoutTruncated: true });
    expect(next.stdout).toBe('z'.repeat(OUTPUT_LIMIT));
    expectNextCaseCaptures();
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

  it('cuts the name of a call that is longer than a name can be', () => {
    const name = 'a'.repeat(NAME_LIMIT + 1);
    const out = run(`def ${name}():\n    raise ValueError("boom")\n\ndef f():\n    return ${name}()\n`, 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'ValueError: boom (line 2)', line: 2 });
    expect(out.trace).toEqual([{ line: 5, name: 'f' }, { line: 2, name: 'a'.repeat(NAME_LIMIT) }]);
  });

  it.each([
    ['zero', '0', 'SyntaxError: m'],
    ['negative', '-1', 'SyntaxError: m (line -1)'],
    ['text', '"x"', 'SyntaxError: m (line x)'],
    ['a fraction', '1.5', 'SyntaxError: m (line 1.5)'],
    ['a boolean', 'True', 'SyntaxError: m (line True)'],
    ['a huge integer', '10**30', `SyntaxError: m (line ${'1' + '0'.repeat(30)})`],
  ])('a syntax error raised by the code with a line that is %s keeps its message and has no line', (_label, lineno, message) => {
    const out = run(`def f():\n    raise SyntaxError("m", ("solution.py", ${lineno}, 0, ""))\n`, 'f', []);
    expect(out).toMatchObject({ ok: false, actual: null, error: message, violation: null, trace: [] });
    expect(out.line).toBeNull();
  });

  it('a syntax error raised by the code with a usable line carries it', () => {
    const out = run('def f():\n    raise SyntaxError("m", ("solution.py", 7, 0, ""))\n', 'f', []);
    expect(out).toMatchObject({ ok: false, error: 'SyntaxError: m (line 7)', line: 7, trace: [] });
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
