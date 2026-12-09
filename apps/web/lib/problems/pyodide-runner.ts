import {
  CASE_TIME_LIMIT_MS,
  caseOutput,
  type CaseExecution,
  type CodeRunner,
  type JsonValue,
  type ProblemSignature,
  type RunPhase,
  type RunRequest,
} from '@ics-select/shared';
import {
  createSandboxTransport,
  withinOutputLimit,
  type DriverConstraints,
  type OutputStream,
  type RunnerTransport,
  type SandboxMessage,
  type TransportFactory,
} from './sandbox-transport';

// Downloading and starting the interpreter is not part of a case's time.
const LOAD_TIME_LIMIT_MS = 60_000;

export class RunnerUnavailableError extends Error {
  constructor(detail?: string) {
    super(`The Python environment could not be loaded.${detail ? ` ${detail}` : ''}`);
    this.name = 'RunnerUnavailableError';
  }
}

export interface PyodideRunnerOptions {
  createTransport?: TransportFactory;
  timeLimitMs?: number;
  loadTimeLimitMs?: number;
}

interface PendingCase {
  id: number;
  timer: ReturnType<typeof setTimeout>;
  finish: (execution: CaseExecution) => void;
  /** What the case wrote so far, as the sandbox reported it while the case ran. */
  written: Record<OutputStream, { text: string; truncated: boolean }>;
}

interface Session {
  transport: RunnerTransport;
  ready: Promise<void>;
  settleReady: { resolve: () => void; reject: (error: Error) => void } | null;
  loadTimer: ReturnType<typeof setTimeout>;
  pending: PendingCase | null;
  /** Whether the interpreter has reported that it is up. */
  loaded: boolean;
  closed: boolean;
}

// A case the runner could not carry out. It is marked `aborted`: there is no
// result of the member's code to judge.
const failure = (error: string): CaseExecution => ({
  actual: null, stdout: '', error, timedOut: false, elapsedMs: 0, aborted: true,
});

/** The problem's constraints in the driver's terms, or null when it declares none. */
export function toDriverConstraints({ params, constraints }: ProblemSignature): DriverConstraints | null {
  const forbidden = constraints?.forbidden ?? [];
  const immutableArgs = (constraints?.immutableParams ?? [])
    .map((name) => ({ index: params.findIndex((p) => p.name === name), name }))
    .filter((arg) => arg.index >= 0);
  return forbidden.length || immutableArgs.length ? { forbidden, immutableArgs } : null;
}

/**
 * CodeRunner backed by CPython in a sandboxed frame. The interpreter is
 * created on first use and reused across runs. When a case exceeds the time
 * limit the whole sandbox is discarded and a new one is started, so the next
 * run works.
 */
export class PyodideRunner implements CodeRunner {
  private readonly createTransport: TransportFactory;
  private readonly timeLimitMs: number;
  private readonly loadTimeLimitMs: number;
  private session: Session | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;

  constructor(options: PyodideRunnerOptions = {}) {
    this.createTransport = options.createTransport ?? createSandboxTransport;
    this.timeLimitMs = options.timeLimitMs ?? CASE_TIME_LIMIT_MS;
    this.loadTimeLimitMs = options.loadTimeLimitMs ?? LOAD_TIME_LIMIT_MS;
  }

  prepare(): void {
    this.ensureSession();
  }

  dispose(): void {
    if (this.session) this.close(this.session, 'The runner was released.', failure('The run was stopped.'));
  }

  run(request: RunRequest): Promise<CaseExecution[]> {
    // Each phase is reported once, when the run enters it.
    let current: RunPhase | null = null;
    const report = (phase: RunPhase) => {
      if (phase === current) return;
      current = phase;
      request.onPhase?.(phase);
    };
    // Reported before this call returns, so the caller knows from the start
    // whether the run begins by waiting for the interpreter.
    report(this.session?.loaded ? 'running' : 'loading');
    // One run at a time: the interpreter executes a single case per message.
    const next = this.queue.then(() => this.runAll(request, report));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async runAll(request: RunRequest, report: (phase: RunPhase) => void): Promise<CaseExecution[]> {
    const results: CaseExecution[] = [];
    const constraints = toDriverConstraints(request.problem);
    for (const [index, c] of request.cases.entries()) {
      const execution = await this.runCase(request, c.args, constraints, report);
      results.push(execution);
      if (execution.aborted || execution.timedOut || execution.error !== null || execution.violation || request.stopWhen?.(execution, index)) break;
    }
    return results;
  }

  private ensureSession(): Session {
    if (this.session) return this.session;
    let settleReady: Session['settleReady'] = null;
    const ready = new Promise<void>((resolve, reject) => {
      settleReady = { resolve, reject };
    });
    // Callers that only warm up never await `ready`.
    ready.catch(() => undefined);

    const session: Session = {
      transport: { post: () => undefined, dispose: () => undefined },
      ready,
      settleReady,
      loadTimer: setTimeout(() => this.close(session, 'Loading took too long.'), this.loadTimeLimitMs),
      pending: null,
      loaded: false,
      closed: false,
    };
    this.session = session;
    session.transport = this.createTransport((message) => this.receive(session, message));
    return session;
  }

  private receive(session: Session, message: SandboxMessage): void {
    if (session.closed) return;
    switch (message.type) {
      case 'ready':
        clearTimeout(session.loadTimer);
        session.loaded = true;
        session.settleReady?.resolve();
        session.settleReady = null;
        return;
      case 'output': {
        const written = session.pending?.id === message.id ? session.pending.written[message.stream] : null;
        // A stream that is full takes no more text.
        if (!written || written.truncated) return;
        const { text, cut } = withinOutputLimit(written.text + message.text);
        written.text = text;
        written.truncated = cut || message.full === true;
        return;
      }
      case 'init-error':
      case 'worker-error': {
        const midRun = session.pending !== null;
        this.close(session, message.message, failure('The Python worker stopped unexpectedly.'));
        if (midRun) this.prepare();
        return;
      }
      case 'result': {
        const pending = session.pending;
        if (!pending || pending.id !== message.id) return;
        const violation = message.violation ?? null;
        const execution: CaseExecution = {
          actual: message.actual,
          ...caseOutput({
            stdout: message.stdout,
            stderr: message.stderr,
            stdoutTruncated: message.stdoutTruncated,
            stderrTruncated: message.stderrTruncated,
            outputUnavailable: message.outputUnavailable,
            errorLine: message.line,
            errorTrace: message.trace,
          }),
          error: message.ok || violation !== null ? null : (message.error ?? 'Unknown error'),
          timedOut: false,
          elapsedMs: Math.round(message.elapsedMs),
          ...(violation !== null && { violation }),
          // The value came back outside the accepted bounds: nothing to judge.
          ...(message.unreadable === true && { aborted: true }),
        };
        if (message.fatal) {
          this.close(session, 'The interpreter stopped.', execution);
          this.prepare();
          return;
        }
        clearTimeout(pending.timer);
        session.pending = null;
        pending.finish(execution);
      }
    }
  }

  /** Ends a session: releases the sandbox and settles whoever was waiting on it. */
  private close(session: Session, detail: string, pendingOutcome?: CaseExecution): void {
    if (session.closed) return;
    session.closed = true;
    clearTimeout(session.loadTimer);
    session.transport.dispose();
    if (this.session === session) this.session = null;
    session.settleReady?.reject(new RunnerUnavailableError(detail));
    session.settleReady = null;
    const pending = session.pending;
    if (pending) {
      session.pending = null;
      clearTimeout(pending.timer);
      pending.finish(pendingOutcome ?? failure(detail));
    }
  }

  private async runCase(
    request: RunRequest,
    args: JsonValue[],
    constraints: DriverConstraints | null,
    report: (phase: RunPhase) => void,
  ): Promise<CaseExecution> {
    const session = this.ensureSession();
    // Only a run that has to wait for the interpreter reports the wait.
    if (!session.loaded) report('loading');
    await session.ready;
    if (session.closed) return failure('The run was stopped.');
    report('running');
    const id = this.nextId++;

    return new Promise<CaseExecution>((finish) => {
      const written: PendingCase['written'] = {
        stdout: { text: '', truncated: false },
        stderr: { text: '', truncated: false },
      };
      const timer = setTimeout(() => {
        // The case is still running: discard the sandbox and start loading a
        // replacement so the next run is ready sooner. The case keeps what it
        // had written by the last report of the sandbox.
        this.close(session, 'Time limit exceeded.', {
          actual: null,
          ...caseOutput({
            stdout: written.stdout.text,
            stderr: written.stderr.text,
            stdoutTruncated: written.stdout.truncated,
            stderrTruncated: written.stderr.truncated,
          }),
          error: null,
          timedOut: true,
          elapsedMs: this.timeLimitMs,
        });
        this.prepare();
      }, this.timeLimitMs);
      session.pending = { id, timer, finish, written };
      session.transport.post({
        type: 'run',
        id,
        code: request.code,
        functionName: request.problem.functionName,
        args,
        constraints,
      });
    });
  }
}
