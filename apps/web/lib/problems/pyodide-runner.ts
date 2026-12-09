import { CASE_TIME_LIMIT_MS, type CaseExecution, type CodeRunner, type JsonValue, type RunRequest } from '@ics-select/shared';

const WORKER_URL = '/workers/python-runner.mjs';
// Downloading and starting the interpreter is not part of a case's time.
const LOAD_TIME_LIMIT_MS = 60_000;

type WorkerResult = {
  type: 'result';
  id: number;
  ok: boolean;
  actual: JsonValue;
  error: string | null;
  stdout: string;
  elapsedMs: number;
  fatal: boolean;
};
type WorkerMessage = { type: 'ready' } | { type: 'init-error'; message: string } | WorkerResult;

export class RunnerUnavailableError extends Error {
  constructor(detail?: string) {
    super(`The Python environment could not be loaded.${detail ? ` ${detail}` : ''}`);
    this.name = 'RunnerUnavailableError';
  }
}

interface Session {
  worker: Worker;
  ready: Promise<void>;
}

/**
 * CodeRunner backed by CPython in a Web Worker. The worker is created on
 * first use, reused across runs, and ended when a case exceeds the time
 * limit; the next run starts a fresh one.
 */
export class PyodideRunner implements CodeRunner {
  private session: Session | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private nextId = 1;

  constructor(private readonly timeLimitMs: number = CASE_TIME_LIMIT_MS) {}

  prepare(): void {
    this.ensureSession().ready.catch(() => undefined);
  }

  run(request: RunRequest): Promise<CaseExecution[]> {
    // One run at a time: the worker executes a single case per message.
    const next = this.queue.then(() => this.runAll(request));
    this.queue = next.catch(() => undefined);
    return next;
  }

  private async runAll(request: RunRequest): Promise<CaseExecution[]> {
    const results: CaseExecution[] = [];
    for (const c of request.cases) {
      const execution = await this.runCase(request, c.args);
      results.push(execution);
      if (execution.timedOut || execution.error !== null) break;
    }
    return results;
  }

  private ensureSession(): Session {
    if (this.session) return this.session;
    const worker = new Worker(WORKER_URL, { type: 'module' });
    const ready = new Promise<void>((resolve, reject) => {
      const fail = (detail?: string) => {
        cleanup();
        this.dispose(worker);
        reject(new RunnerUnavailableError(detail));
      };
      const timer = setTimeout(() => fail('Loading took too long.'), LOAD_TIME_LIMIT_MS);
      const onMessage = (e: MessageEvent<WorkerMessage>) => {
        if (e.data.type === 'ready') {
          cleanup();
          resolve();
        } else if (e.data.type === 'init-error') {
          fail(e.data.message);
        }
      };
      const onError = () => fail();
      const cleanup = () => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
    });
    this.session = { worker, ready };
    return this.session;
  }

  private dispose(worker: Worker): void {
    worker.terminate();
    if (this.session?.worker === worker) this.session = null;
  }

  private async runCase(request: RunRequest, args: JsonValue[]): Promise<CaseExecution> {
    const { worker, ready } = this.ensureSession();
    await ready;
    const id = this.nextId++;

    return new Promise<CaseExecution>((resolve) => {
      const finish = (execution: CaseExecution) => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        resolve(execution);
      };
      const onError = () => {
        this.dispose(worker);
        this.prepare();
        finish({ actual: null, stdout: '', error: 'The Python worker stopped unexpectedly.', timedOut: false, elapsedMs: 0 });
      };
      const timer = setTimeout(() => {
        // The case is still running: end the worker and start loading a
        // replacement so the next run is ready sooner.
        this.dispose(worker);
        this.prepare();
        finish({ actual: null, stdout: '', error: null, timedOut: true, elapsedMs: this.timeLimitMs });
      }, this.timeLimitMs);
      const onMessage = (e: MessageEvent<WorkerMessage>) => {
        const m = e.data;
        if (m.type !== 'result' || m.id !== id) return;
        if (m.fatal) {
          this.dispose(worker);
          this.prepare();
        }
        finish({
          actual: m.actual,
          stdout: m.stdout,
          error: m.ok ? null : (m.error ?? 'Unknown error'),
          timedOut: false,
          elapsedMs: Math.round(m.elapsedMs),
        });
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.postMessage({ id, code: request.code, functionName: request.problem.functionName, args });
    });
  }
}
