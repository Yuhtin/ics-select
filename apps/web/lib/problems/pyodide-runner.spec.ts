import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RunRequest } from '@ics-select/shared';
import { PyodideRunner, RunnerUnavailableError, toDriverConstraints } from './pyodide-runner';
import { CASE_OUTPUT_MAX_LENGTH, judgeCase } from '@ics-select/shared';
import { readSandboxMessage, type RunMessage, type SandboxMessage, type TransportFactory } from './sandbox-transport';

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

  it('says that it is loading before run returns, then running once; a later run reports running only', async () => {
    const { runner, transports } = setup();
    const phases: string[] = [];
    const onPhase = (phase: string) => phases.push(phase);
    const first = runner.run(request([[1], [2]], { onPhase }));
    // Known as soon as the run is asked for: nothing has been awaited yet.
    expect(phases).toEqual(['loading']);
    await settle();
    expect(phases).toEqual(['loading']);
    transports[0].emit({ type: 'ready' });
    await settle();
    expect(phases).toEqual(['loading', 'running']);
    transports[0].answer(1);
    await settle();
    transports[0].answer(2);
    await first;
    // One report per phase, however many cases the run has.
    expect(phases).toEqual(['loading', 'running']);

    phases.length = 0;
    const second = runner.run(request([[1]], { onPhase }));
    expect(phases).toEqual(['running']);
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
    expect(phases).toEqual(['running']);
    await settle();
    transports[0].answer(1);
    await run;
    expect(phases).toEqual(['running']);
  });

  it('a run that starts while a warm-up is still loading reports loading', async () => {
    const { runner, transports } = setup();
    runner.prepare();
    const phases: string[] = [];
    const run = runner.run(request([[1]], { onPhase: (phase) => phases.push(phase) }));
    expect(phases).toEqual(['loading']);
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(1);
    await run;
    expect(phases).toEqual(['loading', 'running']);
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

  describe('output reported while a case runs', () => {
    const started = async () => {
      const { runner, transports } = setup();
      const run = runner.run(request([[1], [2]]));
      await settle();
      transports[0].emit({ type: 'ready' });
      await settle();
      return { run, transport: transports[0], transports };
    };
    const output = (id: number, stream: 'stdout' | 'stderr', text: string): SandboxMessage => ({ type: 'output', id, stream, text });

    it('a case stopped by the time limit keeps what it had written, per stream', async () => {
      const { run, transport } = await started();
      transport.emit(output(1, 'stdout', 'before '));
      transport.emit(output(1, 'stderr', 'warn\n'));
      transport.emit(output(1, 'stdout', 'the loop\n'));
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(run).resolves.toEqual([
        { actual: null, stdout: 'before the loop\n', stderr: 'warn\n', error: null, timedOut: true, elapsedMs: 1_000 },
      ]);
    });

    it('a case stopped by the time limit that wrote nothing has an empty output', async () => {
      const { run } = await started();
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(run).resolves.toEqual([{ actual: null, stdout: '', error: null, timedOut: true, elapsedMs: 1_000 }]);
    });

    it('a case that ends on its own reports the output of its result', async () => {
      const { run, transport } = await started();
      transport.emit(output(1, 'stdout', 'partial'));
      transport.answer(1, { stdout: 'partial and the rest\n' });
      await settle();
      transport.answer(2);
      await expect(run).resolves.toMatchObject([{ stdout: 'partial and the rest\n' }, { stdout: '' }]);
    });

    it('output belongs to the case that wrote it', async () => {
      const { run, transport } = await started();
      transport.emit(output(1, 'stdout', 'first case\n'));
      transport.answer(1);
      await settle();
      // Late or unknown ids are not the running case.
      transport.emit(output(1, 'stdout', 'late\n'));
      transport.emit(output(99, 'stdout', 'unknown\n'));
      transport.emit(output(2, 'stdout', 'second case\n'));
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(run).resolves.toMatchObject([{ stdout: '' }, { stdout: 'second case\n', timedOut: true }]);
    });

    it('a stream the sandbox reports as full is marked as truncated, whatever its length', async () => {
      const { run, transport } = await started();
      transport.emit(output(1, 'stdout', 'x\n'));
      transport.emit({ type: 'output', id: 1, stream: 'stdout', text: '', full: true });
      transport.emit(output(1, 'stdout', 'not kept\n'));
      transport.emit({ type: 'output', id: 1, stream: 'stderr', text: 'e\n', full: true });
      await vi.advanceTimersByTimeAsync(1_000);
      await expect(run).resolves.toEqual([
        {
          actual: null, stdout: 'x\n', stderr: 'e\n', stdoutTruncated: true, stderrTruncated: true,
          error: null, timedOut: true, elapsedMs: 1_000,
        },
      ]);
    });

    it('a hundred lines reported before a case stops are all kept', async () => {
      const { run, transport } = await started();
      const lines = Array.from({ length: 100 }, (_, i) => `${i}\n`);
      for (const line of lines) transport.emit(output(1, 'stdout', line));
      await vi.advanceTimersByTimeAsync(1_000);
      const [execution] = await run;
      expect(execution).toMatchObject({ timedOut: true, stdout: lines.join('') });
      expect(execution.stdoutTruncated).toBeUndefined();
    });

    it('keeps at most what a case keeps of a stream, cut between characters, and marks it', async () => {
      const { run, transport } = await started();
      transport.emit(output(1, 'stdout', 'a'));
      for (let i = 0; i < 4; i += 1) transport.emit(output(1, 'stdout', '\u{1F600}'.repeat(5_000)));
      transport.emit(output(1, 'stdout', 'never kept'));
      transport.emit(output(1, 'stderr', 'x'.repeat(CASE_OUTPUT_MAX_LENGTH)));
      await vi.advanceTimersByTimeAsync(1_000);
      const [execution] = await run;
      expect(execution.stdout).toBe(`a${'\u{1F600}'.repeat(9_999)}`);
      expect(execution.stdoutTruncated).toBe(true);
      // Exactly full is not cut.
      expect(execution.stderr).toHaveLength(CASE_OUTPUT_MAX_LENGTH);
      expect(execution.stderrTruncated).toBeUndefined();
    });
  });

  describe('a failing result whose description cannot be used', () => {
    // As the sandbox would post them, read the way the page reads every message.
    const raw = (extra: Record<string, unknown>) => ({
      type: 'result', id: 1, ok: false, actual: null, error: 'ValueError: boom', stdout: '', elapsedMs: 1, fatal: false, ...extra,
    });

    it.each([
      ['a call with a name of 201 characters', { line: 2, trace: [{ line: 2, name: 'a'.repeat(201) }] }],
      ['a line of zero', { error: 'SyntaxError: m', line: 0, trace: [] }],
      ['a negative line', { error: 'SyntaxError: m (line -1)', line: -1 }],
      ['a line that is text', { error: 'SyntaxError: m (line x)', line: 'x' }],
      ['a fractional line', { error: 'SyntaxError: m (line 1.5)', line: 1.5 }],
      ['calls that are not a list', { trace: { line: 1 } }],
      ['an error stream that is not text', { stderr: null }],
    ])('%s: the case ends as a Runtime Error with its message, without waiting for the time limit', async (_label, extra) => {
      const { runner, transports } = setup();
      const run = runner.run(request([[1]]));
      await settle();
      transports[0].emit({ type: 'ready' });
      await settle();
      const message = readSandboxMessage(raw(extra));
      expect(message).not.toBeNull();
      transports[0].emit(message!);
      // No timer has to fire for the run to end.
      const [execution] = await run;
      expect(execution).toMatchObject({ error: raw(extra).error, timedOut: false, actual: null });
      expect(execution.aborted).toBeUndefined();
      expect(judgeCase([0, 1], execution, 'EXACT')).toBe('RUNTIME_ERROR');
      expect(transports[0].disposed).toBe(false);
    });
  });

  it('carries the mark of output that could not be read back', async () => {
    const { runner, transports } = setup();
    const run = runner.run(request([[1]]));
    await settle();
    transports[0].emit({ type: 'ready' });
    await settle();
    transports[0].answer(42, { outputUnavailable: true });
    await expect(run).resolves.toEqual([
      { actual: 42, stdout: '', outputUnavailable: true, error: null, timedOut: false, elapsedMs: 2 },
    ]);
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
