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
// OUTPUT_LIMIT characters of each; text past the limit is not kept. An error
// carries the line of the member's code it points at and the calls in that
// code that led to it; the driver's own frames are left out, so the line
// numbers are the editor's.

/** Most characters kept of each output stream of a case. */
export const OUTPUT_LIMIT = 20_000;
/** Most calls reported for one error: the ones closest to it. */
export const TRACE_LIMIT = 10;

export const DRIVER = `
import ast
import contextlib
import io
import json
import traceback

__ICS_SOURCE = "solution.py"
__ICS_OUTPUT_LIMIT = ${OUTPUT_LIMIT}
__ICS_TRACE_LIMIT = ${TRACE_LIMIT}


class IcsCapture(io.TextIOBase):
    # A text stream that keeps the first characters written to it, up to a limit.
    def __init__(self, limit):
        super().__init__()
        self.limit = limit
        self.parts = []
        self.size = 0
        self.truncated = False

    def writable(self):
        return True

    def write(self, text):
        if not isinstance(text, str):
            raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        room = self.limit - self.size
        if len(text) > room:
            self.truncated = True
        if room > 0 and text:
            kept = text[:room]
            self.parts.append(kept)
            self.size += len(kept)
        return len(text)

    def text(self):
        return "".join(self.parts)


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
            if frame.filename == __ICS_SOURCE and frame.lineno:
                trace.append({"line": frame.lineno, "name": frame.name})
        if trace:
            line = trace[-1]["line"]
        text = "".join(traceback.format_exception_only(exc)).strip()
    return (f"{text} (line {line})" if line else text), line, trace[-__ICS_TRACE_LIMIT:]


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


def __ics_run_case(code, function_name, args_json, constraints_json="null"):
    out = IcsCapture(__ICS_OUTPUT_LIMIT)
    err = IcsCapture(__ICS_OUTPUT_LIMIT)
    result = None
    error = None
    violation = None
    line = None
    trace = []
    constraints = json.loads(constraints_json) or {}
    try:
        violation, line = __ics_find_forbidden(code, constraints.get("forbidden"))
        if violation is None:
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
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
    except BaseException as exc:
        error, line, trace = __ics_format_error(exc)
    return json.dumps(
        {
            "ok": error is None and violation is None,
            "result": result,
            "error": error,
            "violation": violation,
            "stdout": out.text(),
            "stderr": err.text(),
            "stdoutTruncated": out.truncated,
            "stderrTruncated": err.truncated,
            "line": line,
            "trace": trace,
        }
    )
`;

/** Defines the driver in a loaded interpreter and returns a function that runs one case. */
export function installDriver(pyodide) {
  pyodide.runPython(DRIVER);
  const run = pyodide.globals.get('__ics_run_case');
  return (code, functionName, args, constraints) => {
    const payload = JSON.parse(run(code, functionName, JSON.stringify(args), JSON.stringify(constraints ?? null)));
    return {
      ok: payload.ok,
      actual: payload.ok ? JSON.parse(payload.result) : null,
      error: payload.error,
      violation: payload.violation,
      stdout: payload.stdout,
      stderr: payload.stderr,
      stdoutTruncated: payload.stdoutTruncated,
      stderrTruncated: payload.stderrTruncated,
      line: payload.line,
      trace: payload.trace,
    };
  };
}
