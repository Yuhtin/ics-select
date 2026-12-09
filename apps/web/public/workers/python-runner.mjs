// Python execution worker for the problem page.
//
// Loads CPython (Pyodide) once, then runs one case per message with a generic
// driver: JSON args in -> call the declared function -> JSON return value out.
// The page owns the time limit and ends this worker when a case exceeds it.
//
// Protocol
//   in : { id, code, functionName, args }
//   out: { type: 'ready' }
//        { type: 'init-error', message }
//        { type: 'result', id, ok, actual, error, stdout, elapsedMs, fatal }

const PYODIDE_VERSION = '314.0.8';
const INDEX_URL = `https://cdn.jsdelivr.net/pyodide/v${PYODIDE_VERSION}/full/`;

const DRIVER = `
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
            value = fn(*json.loads(args_json))
            try:
                result = json.dumps(value, allow_nan=False)
            except (TypeError, ValueError) as exc:
                raise TypeError(
                    f"return value of type '{type(value).__name__}' cannot be serialized: {exc}"
                ) from None
    except BaseException as exc:
        error = __ics_format_error(exc)
    return json.dumps(
        {"ok": error is None, "result": result, "error": error, "stdout": out.getvalue()[:__ICS_STDOUT_LIMIT]}
    )
`;

const runCase = (async () => {
  const { loadPyodide } = await import(`${INDEX_URL}pyodide.mjs`);
  const pyodide = await loadPyodide({ indexURL: INDEX_URL });
  pyodide.runPython(DRIVER);
  return pyodide.globals.get('__ics_run_case');
})();

runCase.then(
  () => self.postMessage({ type: 'ready' }),
  (err) => self.postMessage({ type: 'init-error', message: String(err?.message ?? err) }),
);

self.onmessage = async (event) => {
  const { id, code, functionName, args } = event.data;
  let run;
  try {
    run = await runCase;
  } catch {
    return; // init-error was already reported
  }
  const started = performance.now();
  try {
    const payload = JSON.parse(run(code, functionName, JSON.stringify(args)));
    self.postMessage({
      type: 'result',
      id,
      ok: payload.ok,
      actual: payload.ok ? JSON.parse(payload.result) : null,
      error: payload.error,
      stdout: payload.stdout,
      elapsedMs: performance.now() - started,
      fatal: false,
    });
  } catch (err) {
    // The interpreter itself failed (not a Python exception). The page
    // replaces this worker before the next run.
    self.postMessage({
      type: 'result',
      id,
      ok: false,
      actual: null,
      error: String(err?.message ?? err),
      stdout: '',
      elapsedMs: performance.now() - started,
      fatal: true,
    });
  }
};
