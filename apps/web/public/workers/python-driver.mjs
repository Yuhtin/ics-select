// Generic Python driver: JSON args in -> call the declared function -> JSON
// return value out. No per-problem code. Imported by the runner worker and by
// the driver's unit test.
//
// A problem may come with constraints, passed as data:
//   { forbidden: [{ kind, names, message }], immutableArgs: [{ index, name }] }
// Forbidden constructs are looked up in the syntax tree of the code before
// anything runs. Arguments listed in immutableArgs are compared with a copy
// taken before the call. Either one ends the case with a violation message
// instead of a return value.

export const DRIVER = `
import ast
import contextlib
import copy
import io
import json
import traceback

__ICS_SOURCE = "solution.py"
__ICS_STDOUT_LIMIT = 64_000


def __ics_format_error(exc):
    line = None
    if isinstance(exc, SyntaxError) and exc.filename == __ICS_SOURCE:
        line = exc.lineno
        text = f"{type(exc).__name__}: {exc.msg}"
    else:
        for frame in traceback.extract_tb(exc.__traceback__):
            if frame.filename == __ICS_SOURCE:
                line = frame.lineno
        text = "".join(traceback.format_exception_only(exc)).strip()
    return f"{text} (line {line})" if line else text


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
    # Message of the first forbidden construct in the code, by position, or
    # None. Raises SyntaxError when the code does not parse.
    if not rules:
        return None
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
        return None
    line, _, message = min(found)
    return f"{message} (line {line})"


def __ics_run_case(code, function_name, args_json, constraints_json="null"):
    out = io.StringIO()
    result = None
    error = None
    violation = None
    constraints = json.loads(constraints_json) or {}
    try:
        violation = __ics_find_forbidden(code, constraints.get("forbidden"))
        if violation is None:
            with contextlib.redirect_stdout(out):
                scope = {"__name__": "__main__"}
                exec(compile(code, __ICS_SOURCE, "exec"), scope)
                fn = scope.get(function_name)
                if not callable(fn):
                    raise NameError(f"function '{function_name}' is not defined")
                args = json.loads(args_json)
                protected = [
                    (arg["name"], arg["index"], copy.deepcopy(args[arg["index"]]))
                    for arg in constraints.get("immutableArgs") or []
                    if arg["index"] < len(args)
                ]
                value = fn(*args)
                for name, index, before in protected:
                    if args[index] != before:
                        violation = f"This problem does not allow modifying the argument '{name}'."
                        break
                else:
                    result = __ics_serialize(value)
    except BaseException as exc:
        error = __ics_format_error(exc)
    return json.dumps(
        {
            "ok": error is None and violation is None,
            "result": result,
            "error": error,
            "violation": violation,
            "stdout": out.getvalue()[:__ICS_STDOUT_LIMIT],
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
    };
  };
}
