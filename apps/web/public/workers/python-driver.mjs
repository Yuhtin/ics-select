// Generic Python driver: JSON args in -> call the declared function -> JSON
// return value out. No per-problem code. Imported by the runner worker and by
// the driver's unit test.

export const DRIVER = `
import contextlib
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


def __ics_run_case(code, function_name, args_json):
    out = io.StringIO()
    result = None
    error = None
    try:
        with contextlib.redirect_stdout(out):
            scope = {"__name__": "__main__"}
            exec(compile(code, __ICS_SOURCE, "exec"), scope)
            fn = scope.get(function_name)
            if not callable(fn):
                raise NameError(f"function '{function_name}' is not defined")
            result = __ics_serialize(fn(*json.loads(args_json)))
    except BaseException as exc:
        error = __ics_format_error(exc)
    return json.dumps(
        {"ok": error is None, "result": result, "error": error, "stdout": out.getvalue()[:__ICS_STDOUT_LIMIT]}
    )
`;

/** Defines the driver in a loaded interpreter and returns a function that runs one case. */
export function installDriver(pyodide) {
  pyodide.runPython(DRIVER);
  const run = pyodide.globals.get('__ics_run_case');
  return (code, functionName, args) => {
    const payload = JSON.parse(run(code, functionName, JSON.stringify(args)));
    return {
      ok: payload.ok,
      actual: payload.ok ? JSON.parse(payload.result) : null,
      error: payload.error,
      stdout: payload.stdout,
    };
  };
}
