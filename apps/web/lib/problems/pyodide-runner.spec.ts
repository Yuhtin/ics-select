import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunRequest } from '@ics-select/shared';
import { PyodideRunner, RunnerUnavailableError, toDriverConstraints } from './pyodide-runner';
import type { RunMessage, SandboxMessage, TransportFactory } from './sandbox-transport';

class FakeTransport {
  posted: RunMessage[] = [];
  disposed = false;
  constructor(readonly emit: (message: SandboxMessage) => void) {}
  post(message: RunMessage) {
    this.posted.push(message);
  }
  dispose() {
    this.disposed = true;
  }
  /** Answers the latest posted case. */
  answer(actual: unknown, extra: Partial<Extract<SandboxMessage, { type: 'result' }>> = {}) {
    const { id } = this.posted[this.posted.length - 1];
    this.emit({ type: 'result', id, ok: true, actual: actual as never, error: null, stdout: '', elapsedMs: 2.4, fatal: false, ...extra });
  }
}

function setup(options: { timeLimitMs?: number; loadTimeLimitMs?: number } = {}) {
  const transports: FakeTransport[] = [];
  const createTransport: TransportFactory = (onMessage) => {
    const t = new FakeTransport(onMessage);
    transports.push(t);
    return t;
  };
  const runner = new PyodideRunner({ createTransport, timeLimitMs: 1_000, loadTimeLimitMs: 5_000, ...options });
  return { runner, transports };
}

const request = (cases: unknown[][], extra: Partial<RunRequest> = {}): RunRequest => ({
  code: 'def f(x): return x',
  language: 'python',
  problem: { functionName: 'f', params: [{ name: 'x', type: 'int' }] },
  cases: cases.map((args) => ({ args: args as never })),
  ...extra,
});

// Lets promise continuations run without moving the fake clock.
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('PyodideRunner', () => {
  it('starts one sandbox, waits for ready and resolves each case from its result', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1], [2]]));
    await settle();
    expect(transports).toHaveLength(1);
    expect(transports[0].posted).toHaveLength(0); // nothing is sent before ready

    transports[0].emit({ type: 'ready' });
    await settle();
    expect(transports[0].posted).toEqual([
      { type: 'run', id: 1, code: 'def f(x): return x', functionName: 'f', args: [1], constraints: null },
    ]);

    transports[0].answer(1, { stdout: 'hi\n' });
    await settle();
    expect(transports[0].posted[1]).toMatchObject({ id: 2, args: [2] });
    transports[0].answer(2);

    await expect(run).resolves.toEqual([
      { actual: 1, stdout: 'hi\n', error: null, timedOut: false, elapsedMs: 2 },
      { actual: 2, stdout: '', error: null, timedOut: false, elapsedMs: 2 },
    ]);
    expect(transports[0].disposed).toBe(false); // reused by the next run
  });

  it('carries what the case wrote and where its error points', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    const trace = [{ line: 4, name: 'f' }, { line: 2, name: 'helper' }];
    transports[0].answer(null, {
      ok: false, error: 'ValueError: boom (line 2)', stdout: 'out\n', stderr: 'err\n', stdoutTruncated: true,
      stderrTruncated: false, line: 2, trace,
    });
    await expect(run).resolves.toEqual([
      {
        actual: null, stdout: 'out\n', stderr: 'err\n', stdoutTruncated: true, errorLine: 2, errorTrace: trace,
        error: 'ValueError: boom (line 2)', timedOut: false, elapsedMs: 2,
      },
    ]);
  });

  it('a broken rule carries its line', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(null, { ok: false, violation: 'No division. (line 3)', line: 3, stderr: '', trace: [] });
    await expect(run).resolves.toEqual([
      { actual: null, stdout: '', errorLine: 3, error: null, timedOut: false, elapsedMs: 2, violation: 'No division. (line 3)' },
    ]);
  });

  it('reports loading while it waits for the interpreter, then running; a later run reports running only', async () => {
    const { runner, transports } = setup();
    const phases: string[] = [];
    const onPhase = (phase: string) => phases.push(phase);
    const first = runner.run(request([[1], [2]], { onPhase }));
    await settle();
    expect(phases).toEqual(['loading']);
    transports[0].emit({ type: 'ready' });
    await settle();
    expect(phases).toEqual(['loading', 'running']);
    transports[0].answer(1);
    await settle();
    transports[0].answer(2);
    await first;
    // The second case found the interpreter up.
    expect(phases).toEqual(['loading', 'running', 'running']);

    phases.length = 0;
    const second = runner.run(request([[1]], { onPhase }));
    await settle();
    transports[0].answer(1);
    await second;
    expect(phases).toEqual(['running']);
  });

  it('a run that starts after a warm-up finished does not report loading', async () => {
    const { runner, transports } = setup();
    runner.prepare();
    transports[0].emit({ type: 'ready' });
    const phases: string[] = [];
    const run = runner.run(request([[1]], { onPhase: (phase) => phases.push(phase) }));
    await settle();
    transports[0].answer(1);
    await run;
    expect(phases).toEqual(['running']);
  });

  it('reports loading again after a time limit replaced the sandbox, and when loading failed', async () => {
    const { runner, transports } = setup();
    const phases: string[] = [];
    const onPhase = (phase: string) => phases.push(phase);
    const slow = runner.run(request([[1]], { onPhase }));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(slow).resolves.toMatchObject([{ timedOut: true }]);

    phases.length = 0;
    const next = runner.run(request([[1]], { onPhase }));
    await settle();
    expect(phases).toEqual(['loading']);
    transports[1].emit({ type: 'init-error', message: 'offline' });
    await expect(next).rejects.toBeInstanceOf(RunnerUnavailableError);

    // Nothing is kept of the failed load: the next run starts a new sandbox.
    phases.length = 0;
    const retry = runner.run(request([[7]], { onPhase }));
    await settle();
    expect(transports).toHaveLength(3);
    transports[2].emit({ type: 'ready' });
    await settle();
    transports[2].answer(7);
    await expect(retry).resolves.toMatchObject([{ actual: 7 }]);
    expect(phases).toEqual(['loading', 'running']);
  });

  it('ignores results that do not belong to the pending case', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].emit({ type: 'result', id: 999, ok: true, actual: 'stale', error: null, stdout: '', elapsedMs: 1, fatal: false });
    transports[0].answer('fresh');
    await expect(run).resolves.toMatchObject([{ actual: 'fresh' }]);
  });

  it('stops after a case that reports an error', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1], [2]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(null, { ok: false, error: 'ValueError: boom (line 1)' });
    await expect(run).resolves.toEqual([
      { actual: null, stdout: '', error: 'ValueError: boom (line 1)', timedOut: false, elapsedMs: 2 },
    ]);
    expect(transports[0].posted).toHaveLength(1);
  });

  it('stops when stopWhen says so and does not execute the remaining cases', async () => {
    const { runner, transports } = setup();
    const stopWhen = vi.fn((_execution, index: number) => index === 1);
    const run = runner.run(request([[1], [2], [3]], { stopWhen }));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(1);
    await settle();
    transports[0].answer('wrong');
    await expect(run).resolves.toHaveLength(2);
    expect(transports[0].posted).toHaveLength(2);
    expect(stopWhen).toHaveBeenCalledTimes(2);
  });

  it('a case over the time limit is reported as timed out, the sandbox is discarded and a new one is started', async () => {
    const { runner, transports } = setup({ timeLimitMs: 1_000 });
    const run = runner.run(request([[1], [2]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();

    await vi.advanceTimersByTimeAsync(999);
    expect(transports[0].disposed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(run).resolves.toEqual([{ actual: null, stdout: '', error: null, timedOut: true, elapsedMs: 1_000 }]);
    expect(transports[0].disposed).toBe(true);
    expect(transports[0].posted).toHaveLength(1); // the second case never ran
    expect(transports).toHaveLength(2); // replacement already loading

    // The next run uses the replacement.
    const again = runner.run(request([[7]]));
    await settle();
    transports[1].emit({ type: 'ready' });
    await settle();
    transports[1].answer(7);
    await expect(again).resolves.toMatchObject([{ actual: 7, timedOut: false }]);
    expect(transports).toHaveLength(2);
  });

  it('a late result from a discarded sandbox is ignored', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    await vi.advanceTimersByTimeAsync(1_000);
    transports[0].answer('late');
    await expect(run).resolves.toMatchObject([{ timedOut: true, actual: null }]);
  });

  it('runs are serialized: the second starts only after the first finishes', async () => {
    const { runner, transports } = setup();
    const first = runner.run(request([[1]]));
    const second = runner.run(request([[2]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    expect(transports[0].posted.map((m) => m.args)).toEqual([[1]]);

    transports[0].answer('a');
    await settle();
    expect(transports[0].posted.map((m) => m.args)).toEqual([[1], [2]]);
    transports[0].answer('b');

    await expect(first).resolves.toMatchObject([{ actual: 'a' }]);
    await expect(second).resolves.toMatchObject([{ actual: 'b' }]);
    expect(transports).toHaveLength(1);
  });

  it('a failed run does not block the next one', async () => {
    const { runner, transports } = setup();
    const first = runner.run(request([[1]]));
    const second = runner.run(request([[2]]));
    first.catch(() => undefined);
    await settle();
    transports[0].emit({ type: 'init-error', message: 'no network' });
    await expect(first).rejects.toBeInstanceOf(RunnerUnavailableError);
    await settle();
    expect(transports).toHaveLength(2);
    transports[1].emit({ type: 'ready' });
    await settle();
    transports[1].answer(2);
    await expect(second).resolves.toMatchObject([{ actual: 2 }]);
  });

  it('rejects with RunnerUnavailableError when loading takes too long', async () => {
    const { runner, transports } = setup({ loadTimeLimitMs: 5_000 });
    const run = runner.run(request([[1]]));
    run.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(run).rejects.toThrow(/Loading took too long/);
    expect(transports[0].disposed).toBe(true);
  });

  it('a worker failure mid-run ends the case with an error and replaces the sandbox', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].emit({ type: 'worker-error', message: 'crashed' });
    await expect(run).resolves.toMatchObject([{ error: 'The Python worker stopped unexpectedly.', timedOut: false, aborted: true }]);
    expect(transports[0].disposed).toBe(true);
    expect(transports).toHaveLength(2);
  });

  it('prepare starts the sandbox once; dispose releases it and the next use starts a new one', async () => {
    const { runner, transports } = setup();
    runner.prepare();
    runner.prepare();
    expect(transports).toHaveLength(1);

    runner.dispose();
    expect(transports[0].disposed).toBe(true);
    runner.dispose(); // no-op
    await settle();
    expect(transports).toHaveLength(1); // nothing is restarted on its own

    runner.prepare();
    expect(transports).toHaveLength(2);
  });

  it('dispose during a run ends the pending case and leaves no timer behind', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1], [2]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    runner.dispose();
    await expect(run).resolves.toEqual([
      { actual: null, stdout: '', error: 'The run was stopped.', timedOut: false, elapsedMs: 0, aborted: true },
    ]);
    expect(transports[0].disposed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect(transports).toHaveLength(1);
  });
});

describe('cases without a result of the member\'s code', () => {
  const start = async (cases: unknown[][] = [[1], [2]]) => {
    const ctx = setup();
    const run = ctx.runner.run(request(cases));
    await settle();
    ctx.transports[0].emit({ type: 'ready' });
    await settle();
    return { ...ctx, run };
  };

  it('a returned value the transport could not read is aborted and ends the run', async () => {
    const { run, transports } = await start();
    transports[0].answer(null, { ok: false, error: 'The returned value is too large.', unreadable: true });
    const executions = await run;
    expect(executions).toHaveLength(1);
    expect(executions[0]).toMatchObject({ aborted: true, error: 'The returned value is too large.' });
  });

  it('a run whose sandbox is released before it is ready rejects', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    runner.dispose();
    transports[0]?.emit({ type: 'ready' });
    await expect(run).rejects.toBeInstanceOf(RunnerUnavailableError);
  });

  it.each([
    ['a Python exception', { ok: false, error: 'ValueError: boom (line 2)' }],
    ['a wrong value', { ok: true }],
    ['an interpreter failure', { ok: false, error: 'RangeError: Maximum call stack size exceeded', fatal: true }],
    ['a constraint violation', { ok: false, violation: 'No division.' }],
  ])('%s is a result of the member\'s code, not aborted', async (_label, extra) => {
    const { run, transports } = await start([[1]]);
    transports[0].answer(null, extra);
    const [execution] = await run;
    expect(execution.aborted).toBeUndefined();
  });

  it('a timed out case is not aborted', async () => {
    const { run } = await start([[1]]);
    await vi.advanceTimersByTimeAsync(1_000);
    const [execution] = await run;
    expect(execution).toMatchObject({ timedOut: true });
    expect(execution.aborted).toBeUndefined();
  });
});

describe('problem constraints', () => {
  const noDivision = { kind: 'operator' as const, names: ['Div'], message: 'No division.' };
  const params = [{ name: 'nums', type: 'list[int]' }, { name: 'k', type: 'int' }];

  it('toDriverConstraints is null for a problem that declares no rule', () => {
    expect(toDriverConstraints({ functionName: 'f', params })).toBeNull();
    expect(toDriverConstraints({ functionName: 'f', params, constraints: null })).toBeNull();
    expect(toDriverConstraints({ functionName: 'f', params, constraints: { forbidden: [], immutableParams: [] } })).toBeNull();
  });

  it('toDriverConstraints keeps the forbidden rules and resolves protected params to argument positions', () => {
    expect(
      toDriverConstraints({ functionName: 'f', params, constraints: { forbidden: [noDivision], immutableParams: ['k', 'nums'] } }),
    ).toEqual({ forbidden: [noDivision], immutableArgs: [{ index: 1, name: 'k' }, { index: 0, name: 'nums' }] });
    expect(toDriverConstraints({ functionName: 'f', params, constraints: { immutableParams: ['nums'] } })).toEqual({
      forbidden: [],
      immutableArgs: [{ index: 0, name: 'nums' }],
    });
  });

  it('sends the constraints with every case', async () => {
    const { runner, transports } = setup();
    const problem = { functionName: 'f', params, constraints: { forbidden: [noDivision], immutableParams: ['nums'] } };
    const run = runner.run(request([[[1], 0], [[2], 0]], { problem }));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(1);
    await settle();
    transports[0].answer(2);
    await run;
    const sent = { forbidden: [noDivision], immutableArgs: [{ index: 0, name: 'nums' }] };
    expect(transports[0].posted.map((m) => m.constraints)).toEqual([sent, sent]);
  });

  it('a violation ends the run: the case carries the rule message and the remaining cases are not executed', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1], [2]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(null, { ok: false, violation: 'No division. (line 2)' });
    await expect(run).resolves.toEqual([
      { actual: null, stdout: '', error: null, timedOut: false, elapsedMs: 2, violation: 'No division. (line 2)' },
    ]);
    expect(transports[0].posted).toHaveLength(1);
    expect(transports[0].disposed).toBe(false); // the interpreter is reused
  });
});
