// Generic Python driver: JSON args in -> call the declared function -> JSON
// return value out. No per-problem code. Imported by the runner worker and by
// the driver's unit test.
//
// A problem may come with constraints, passed as data:
//   { forbidden: [{ kind, names, message }], immutableArgs: [{ index, name }] }
// Forbidden constructs are looked up in the syntax tree of the code before
// anything runs. Arguments listed in immutableArgs are compared, after the
// call, with the same arguments decoded again from the JSON input. Either one ends the case with a violation message
// instead of a return value.
//
// What the code writes to stdout and stderr is kept per case, up to
// OUTPUT_LIMIT UTF-16 code units of each, cut between characters; text past
// the limit is not kept. While a case runs, what it wrote so far is also
// handed to onOutput in pieces, so a case that is stopped before it ends
// still has output to show. An error carries the line of the member's code it
// points at and the calls in that code that led to it; the driver's own
// frames are left out, so the line numbers are the editor's.

/** Most UTF-16 code units kept of each output stream of a case. */
export const OUTPUT_LIMIT = 20_000;
/** Most calls reported for one error: the ones closest to it. */
export const TRACE_LIMIT = 10;
/** Most characters reported of the name of a call. */
export const NAME_LIMIT = 200;

export const DRIVER = `
import ast
import io
import json
import os
import sys
import time
import traceback

__ICS_SOURCE = "solution.py"
__ICS_OUTPUT_LIMIT = ${OUTPUT_LIMIT}
__ICS_TRACE_LIMIT = ${TRACE_LIMIT}
__ICS_NAME_LIMIT = ${NAME_LIMIT}
# Output is handed over at every write that ends a line. Text that does not
# end a line is handed over once this many characters or this much time have
# gone by since the last time.
__ICS_FORWARD_CHARS = 1000
__ICS_FORWARD_SECONDS = 0.1


class IcsStream(io.TextIOBase):
    # What the code sees as sys.stdout and sys.stderr: a text stream that is
    # only written to. One object per stream lives as long as the interpreter,
    # so a logging handler bound to it writes to whichever case is running.
    # Its only state is where writes go; the text of a case is kept outside
    # it, by __ics_capture.
    __slots__ = ("write",)
    encoding = "utf-8"
    errors = "strict"
    newlines = None
    line_buffering = False
    closed = False

    def flush(self):
        pass

    def close(self):
        pass

    def writable(self):
        return True

    def isatty(self):
        return False


# Streams are set up before every case.
__ICS_STREAM_CLASS = IcsStream
__ICS_STREAM_ATTRS = dict(vars(IcsStream))
__ICS_SET_WRITE = __ICS_STREAM_ATTRS["write"].__set__
__ICS_STREAMS = {}
__ICS_SINK = []


def __ics_sink():
    # Where writes go once a stream is full, and between cases: a text file
    # that keeps nothing.
    if not __ICS_SINK or __ICS_SINK[0].closed:
        __ICS_SINK[:] = [open(os.devnull, "w", encoding="utf-8", errors="surrogatepass")]
    return __ICS_SINK[0].write


def __ics_streams():
    # The two stream objects, with their class as it was defined.
    cls = __ICS_STREAM_CLASS
    for name in list(vars(cls)):
        if name not in __ICS_STREAM_ATTRS:
            try:
                delattr(cls, name)
            except Exception:
                pass
    for name, value in __ICS_STREAM_ATTRS.items():
        if vars(cls).get(name) is not value:
            try:
                setattr(cls, name, value)
            except Exception:
                pass
    for name in ("stdout", "stderr"):
        stream = __ICS_STREAMS.get(name)
        if type(stream) is not cls:
            __ICS_STREAMS[name] = cls()
        else:
            # Attributes a case set on the stream do not reach the next one.
            extra = getattr(stream, "__dict__", None)
            if extra:
                extra.clear()
    return __ICS_STREAMS["stdout"], __ICS_STREAMS["stderr"]


def __ics_fit(text, limit):
    # (the text cut to at most limit UTF-16 code units, whether it was cut).
    # The cut never falls between the two units of one character. The page
    # counts the same way.
    if len(text) * 2 <= limit or text.isascii():
        return (text, False) if len(text) <= limit else (text[:limit], True)
    units = 0
    for index, char in enumerate(text):
        units += 2 if ord(char) > 0xFFFF else 1
        if units > limit:
            return text[:index], True
    return text, False


def __ics_capture(stream, name, emit, sink):
    # Points the stream at a new capture and returns two functions: one reads
    # it, as (text, truncated), and one ends it. The text and the room left
    # live here, not on the stream. Once the stream is full its writes go
    # straight to the sink. After the capture ended, its write function keeps
    # nothing and hands nothing over.
    limit = __ICS_OUTPUT_LIMIT
    set_write = __ICS_SET_WRITE
    now = time.monotonic
    parts = []
    append = parts.append
    room = limit
    truncated = False
    # True once the capture takes no more text: it is full, or it ended.
    done = False
    forwarded = 0
    waiting = 0
    last = now()

    def forward(full=False):
        nonlocal forwarded, waiting, last, emit
        waiting = 0
        last = now()
        if emit is None or (forwarded >= len(parts) and not full):
            return
        chunk = "".join(parts[forwarded:])
        forwarded = len(parts)
        try:
            emit(name, chunk, full)
        except BaseException:
            emit = None

    def write(text):
        nonlocal room, truncated, done, waiting
        if done:
            return len(text)
        if type(text) is not str:
            if not isinstance(text, str):
                raise TypeError(f"write() argument must be str, not {type(text).__name__}")
            # A subclass of str is written as the text it holds.
            text = str.__str__(text)
        size = len(text)
        if not size:
            return 0
        if size > room:
            if room > 0:
                append(text[:room])
            room = -1
            truncated = True
            done = True
            set_write(stream, sink)
            # Says that the stream is full, with what was not handed over yet.
            forward(True)
            return size
        room -= size
        append(text)
        if emit is not None:
            if text[-1:] == "\\n":
                forward()
            else:
                waiting += size
                if waiting >= __ICS_FORWARD_CHARS or now() - last >= __ICS_FORWARD_SECONDS:
                    forward()
        return size

    def read():
        # The limit is applied again when the text is read.
        text = "".join(parts)
        fitted, cut = __ics_fit(text[:limit], limit)
        return fitted, truncated is True or cut or len(text) > limit

    def end():
        nonlocal room, done
        room = -1
        done = True

    set_write(stream, write)
    return read, end


def __ics_line(value):
    # A line number as the editor counts them, or None.
    return value if type(value) is int and 0 < value < 2**31 else None


def __ics_format_error(exc):
    # (message, line, calls): the line and the calls are the ones in the
    # member's code, so the driver never shows up in them.
    line = None
    trace = []
    if isinstance(exc, SyntaxError) and exc.filename == __ICS_SOURCE:
        line = exc.lineno
        text = f"{type(exc).__name__}: {exc.msg}"
    else:
        for frame in traceback.extract_tb(exc.__traceback__):
            if frame.filename == __ICS_SOURCE and __ics_line(frame.lineno):
                trace.append({"line": frame.lineno, "name": str(frame.name)[:__ICS_NAME_LIMIT]})
        if trace:
            line = trace[-1]["line"]
        text = "".join(traceback.format_exception_only(exc)).strip()
    return (f"{text} (line {line})" if line else text), __ics_line(line), trace[-__ICS_TRACE_LIMIT:]


def __ics_check_keys(value):
    # JSON object keys are strings; other key types would be converted and
    # could merge distinct keys, so they are reported instead.
    if isinstance(value, dict):
        for key, item in value.items():
            if not isinstance(key, str):
                raise TypeError(
                    f"return value has a dict key of type '{type(key).__name__}'; dict keys must be strings"
                )
            __ics_check_keys(item)
    elif isinstance(value, (list, tuple)):
        for item in value:
            __ics_check_keys(item)


def __ics_serialize(value):
    __ics_check_keys(value)
    try:
        return json.dumps(value, allow_nan=False)
    except (TypeError, ValueError) as exc:
        raise TypeError(
            f"return value of type '{type(value).__name__}' cannot be serialized: {exc}"
        ) from None


def __ics_module_names(module):
    # "a.b.c" is matched as "a.b.c" and as its top-level package "a".
    return {module, module.split(".")[0]}


def __ics_constructs(node):
    # The (kind, name) pairs a syntax node stands for. The kinds are the ones
    # a problem's forbidden-construct rules are declared with.
    if isinstance(node, (ast.BinOp, ast.AugAssign, ast.UnaryOp)):
        yield "operator", type(node.op).__name__
    elif isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name):
            yield "call", node.func.id
        elif isinstance(node.func, ast.Attribute):
            yield "call", node.func.attr
    elif isinstance(node, ast.Import):
        for alias in node.names:
            for name in __ics_module_names(alias.name):
                yield "import", name
    elif isinstance(node, ast.ImportFrom):
        for name in __ics_module_names(node.module or ""):
            yield "import", name
    elif isinstance(node, ast.Attribute):
        yield "attribute", node.attr
    elif isinstance(node, ast.Constant) and isinstance(node.value, str):
        yield "attribute", node.value


def __ics_find_forbidden(code, rules):
    # (message, line) of the first forbidden construct in the code, by
    # position, or (None, None). Raises SyntaxError when the code does not parse.
    if not rules:
        return None, None
    messages = {}
    for rule in rules:
        for name in rule["names"]:
            messages.setdefault((rule["kind"], name), rule["message"])
    found = []
    for node in ast.walk(ast.parse(code, __ICS_SOURCE)):
        for construct in __ics_constructs(node):
            if construct in messages:
                found.append((node.lineno, node.col_offset, messages[construct]))
    if not found:
        return None, None
    line, _, message = min(found)
    return f"{message} (line {line})", line


def __ics_execute(code, function_name, args_json, constraints_json, emit):
    out, err = __ics_streams()
    sink = __ics_sink()
    read_out, end_out = __ics_capture(out, "stdout", emit, sink)
    read_err, end_err = __ics_capture(err, "stderr", emit, sink)
    result = None
    error = None
    violation = None
    line = None
    trace = []
    constraints = json.loads(constraints_json) or {}
    try:
        violation, line = __ics_find_forbidden(code, constraints.get("forbidden"))
        if violation is None:
            previous = sys.stdout, sys.stderr
            sys.stdout, sys.stderr = out, err
            try:
                scope = {"__name__": "__main__"}
                exec(compile(code, __ICS_SOURCE, "exec"), scope)
                fn = scope.get(function_name)
                if not callable(fn):
                    raise NameError(f"function '{function_name}' is not defined")
                args = json.loads(args_json)
                value = fn(*args)
                protected = constraints.get("immutableArgs") or []
                original = json.loads(args_json) if protected else args
                for arg in protected:
                    index = arg["index"]
                    if index < len(args) and args[index] != original[index]:
                        violation = f"This problem does not allow modifying the argument '{arg['name']}'."
                        break
                else:
                    result = __ics_serialize(value)
            finally:
                sys.stdout, sys.stderr = previous
    except BaseException as exc:
        error, line, trace = __ics_format_error(exc)
    payload = {
        "ok": error is None and violation is None,
        "result": result,
        "error": error,
        "violation": violation,
        "line": __ics_line(line),
        "trace": trace,
    }
    try:
        payload["stdout"], payload["stdoutTruncated"] = read_out()
        payload["stderr"], payload["stderrTruncated"] = read_err()
        payload["outputUnavailable"] = False
    except BaseException:
        payload.update(stdout="", stderr="", stdoutTruncated=False, stderrTruncated=False, outputUnavailable=True)
    finally:
        # Nothing written between cases is kept, through the streams or
        # through a write function of this case.
        end_out()
        end_err()
        __ICS_SET_WRITE(out, sink)
        __ICS_SET_WRITE(err, sink)
    return json.dumps(payload)


def __ics_run_case(code, function_name, args_json, constraints_json="null", emit=None):
    try:
        return __ics_execute(code, function_name, args_json, constraints_json, emit)
    except BaseException:
        # The case ended in a way the steps above do not report.
        return json.dumps(
            {
                "ok": False,
                "result": None,
                "error": "The case could not be completed.",
                "violation": None,
                "line": None,
                "trace": [],
                "stdout": "",
                "stderr": "",
                "stdoutTruncated": False,
                "stderrTruncated": False,
                "outputUnavailable": True,
            }
        )
`;

/**
 * Defines the driver in a loaded interpreter and returns a function that runs
 * one case. `onOutput(stream, text, full)` receives what the case writes while
 * it runs: `stream` is "stdout" or "stderr", and `full` is true when the
 * stream reached OUTPUT_LIMIT and keeps no more text.
 */
export function installDriver(pyodide, { onOutput } = {}) {
  pyodide.runPython(DRIVER);
  const run = pyodide.globals.get('__ics_run_case');
  return (code, functionName, args, constraints) => {
    const payload = JSON.parse(
      run(code, functionName, JSON.stringify(args), JSON.stringify(constraints ?? null), onOutput ?? null),
    );
    return {
      ok: payload.ok,
      actual: payload.ok ? JSON.parse(payload.result) : null,
      error: payload.error,
      violation: payload.violation,
      stdout: payload.stdout,
      stderr: payload.stderr,
      stdoutTruncated: payload.stdoutTruncated,
      stderrTruncated: payload.stderrTruncated,
      outputUnavailable: payload.outputUnavailable,
      line: payload.line,
      trace: payload.trace,
    };
  };
}
