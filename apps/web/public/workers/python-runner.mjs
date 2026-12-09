// Python execution worker for the problem page.
//
// Loads CPython (Pyodide) once from the app's own /pyodide/ directory, then
// runs one case per message through the generic driver. It is started by
// python-sandbox.html, which relays messages to and from the page. The page
// owns the time limit and discards the sandbox when a case exceeds it.
//
// Protocol
//   in : { id, code, functionName, args, constraints }
//   out: { type: 'ready' }
//        { type: 'init-error', message }
//        { type: 'result', id, ok, actual, error, violation, stdout, stderr,
//          stdoutTruncated, stderrTruncated, line, trace, elapsedMs, fatal }

import { PYODIDE_INDEX_URL } from '../pyodide/index.mjs';
import { installDriver } from './python-driver.mjs';

const runCase = (async () => {
  const { loadPyodide } = await import(`${PYODIDE_INDEX_URL}pyodide.mjs`);
  return installDriver(await loadPyodide({ indexURL: PYODIDE_INDEX_URL }));
})();

runCase.then(
  () => self.postMessage({ type: 'ready' }),
  (err) => self.postMessage({ type: 'init-error', message: String(err?.message ?? err) }),
);

self.onmessage = async (event) => {
  const { id, code, functionName, args, constraints } = event.data;
  let run;
  try {
    run = await runCase;
  } catch {
    return; // init-error was already reported
  }
  const started = performance.now();
  try {
    const outcome = run(code, functionName, args, constraints ?? null);
    self.postMessage({ type: 'result', id, ...outcome, elapsedMs: performance.now() - started, fatal: false });
  } catch (err) {
    // The interpreter itself failed (not a Python exception). The page
    // replaces the sandbox before the next run.
    self.postMessage({
      type: 'result',
      id,
      ok: false,
      actual: null,
      error: String(err?.message ?? err),
      violation: null,
      stdout: '',
      elapsedMs: performance.now() - started,
      fatal: true,
    });
  }
};
