import {
  CASE_OUTPUT_MAX_LENGTH,
  isBoundedJson,
  type ForbiddenConstructRule,
  type JsonBounds,
  type JsonValue,
  type TraceFrame,
} from '@ics-select/shared';

/** A problem's constraints as the Python driver reads them: protected arguments by position. */
export type DriverConstraints = {
  forbidden: ForbiddenConstructRule[];
  immutableArgs: { index: number; name: string }[];
};

/** Page -> sandbox. */
export type RunMessage = {
  type: 'run';
  id: number;
  code: string;
  functionName: string;
  args: JsonValue[];
  constraints: DriverConstraints | null;
};

export type OutputStream = 'stdout' | 'stderr';

/** Sandbox -> page. */
export type SandboxMessage =
  | { type: 'ready' }
  /**
   * Text the running case wrote since the last message of its kind. `full`
   * says the stream reached its limit: the case wrote more than is kept.
   */
  | { type: 'output'; id: number; stream: OutputStream; text: string; full?: boolean }
  | { type: 'init-error'; message: string }
  | { type: 'worker-error'; message: string }
  | {
      type: 'result';
      id: number;
      ok: boolean;
      actual: JsonValue;
      error: string | null;
      /** Message of the problem constraint the case broke. */
      violation?: string | null;
      stdout: string;
      stderr?: string;
      /** Whether the stream was cut at CASE_OUTPUT_MAX_LENGTH. */
      stdoutTruncated?: boolean;
      stderrTruncated?: boolean;
      /** True when what the case wrote could not be read back. */
      outputUnavailable?: boolean;
      /** Line of the member's code the error or the broken rule points at. */
      line?: number | null;
      /** The calls in the member's code that led to the error, outermost first. */
      trace?: TraceFrame[];
      elapsedMs: number;
      fatal: boolean;
      /** Set by `readSandboxMessage` when the returned value was left out because it is outside RETURN_VALUE_BOUNDS. */
      unreadable?: boolean;
    };

/** The channel between the runner and wherever the interpreter lives. */
export interface RunnerTransport {
  post(message: RunMessage): void;
  /** Ends the interpreter and stops delivering messages. */
  dispose(): void;
}

export type TransportFactory = (onMessage: (message: SandboxMessage) => void) => RunnerTransport;

const SANDBOX_URL = '/workers/python-sandbox.html';

// Limits for a returned value: the page compares it and keeps it in state.
// The size leaves room for the largest answer a seeded problem expects (a
// spec checks every one against it); the display truncates on its own.
export const RETURN_VALUE_BOUNDS: JsonBounds = { maxDepth: 64, maxSize: 2_000_000 };

export const UNUSABLE_RETURN_VALUE = 'The returned value is too large or too deeply nested to be checked.';

// Most calls of an error a result may list; the driver sends fewer.
const TRACE_MAX_FRAMES = 50;
const NAME_MAX_LENGTH = 200;

const isLine = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0;

/** The line when it is one the editor could have, otherwise null. */
const readLine = (value: unknown): number | null => (isLine(value) ? value : null);

/**
 * The calls of an error as far as they can be shown: entries that are not a
 * call with a line are left out, long names are cut, and of a long list the
 * ones closest to the error are kept.
 */
function readTrace(value: unknown): TraceFrame[] {
  if (!Array.isArray(value)) return [];
  const frames: TraceFrame[] = [];
  // From the end: a very long list is not walked past what is kept.
  for (let i = value.length - 1; i >= 0 && frames.length < TRACE_MAX_FRAMES; i -= 1) {
    const frame: unknown = value[i];
    if (typeof frame !== 'object' || frame === null) continue;
    const { line, name } = frame as Record<string, unknown>;
    if (isLine(line)) frames.push({ line, name: typeof name === 'string' ? name.slice(0, NAME_MAX_LENGTH) : '' });
  }
  return frames.reverse();
}

/**
 * `text` within CASE_OUTPUT_MAX_LENGTH UTF-16 code units. The cut never falls
 * between the two units of one character.
 */
export function withinOutputLimit(text: string, limit = CASE_OUTPUT_MAX_LENGTH): { text: string; cut: boolean } {
  if (text.length <= limit) return { text, cut: false };
  const last = text.charCodeAt(limit - 1);
  const splitsPair = last >= 0xd800 && last <= 0xdbff;
  return { text: text.slice(0, splitsPair ? limit - 1 : limit), cut: true };
}

/**
 * Checks the envelope of a message: the fields a result cannot be judged
 * without. The `actual` of a result and the fields that only describe it
 * (output besides stdout, where an error points) are read by `readSandboxMessage`.
 */
function isSandboxEnvelope(value: unknown): value is SandboxMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  switch (m.type) {
    case 'ready':
      return true;
    case 'output':
      return Number.isInteger(m.id) && (m.stream === 'stdout' || m.stream === 'stderr') && typeof m.text === 'string';
    case 'init-error':
    case 'worker-error':
      return typeof m.message === 'string';
    case 'result':
      return (
        Number.isInteger(m.id) &&
        typeof m.ok === 'boolean' &&
        (m.error === null || typeof m.error === 'string') &&
        (m.violation === undefined || m.violation === null || typeof m.violation === 'string') &&
        typeof m.stdout === 'string' &&
        typeof m.elapsedMs === 'number' &&
        typeof m.fatal === 'boolean'
      );
    default:
      return false;
  }
}

/**
 * Reads a message posted by the sandbox. Returns null for anything that is
 * not a protocol message. A result whose `actual` is not a plain JSON value
 * within RETURN_VALUE_BOUNDS is delivered without the value and marked
 * `unreadable`: the case then has no result to judge. The fields that only
 * describe a result never keep it from being delivered: one that cannot be
 * used is left out or cut to what can be shown.
 */
export function readSandboxMessage(value: unknown): SandboxMessage | null {
  if (!isSandboxEnvelope(value)) return null;
  if (value.type === 'output') {
    // A piece is never longer than a stream can be; the runner adds the pieces up.
    const { text, cut } = withinOutputLimit(value.text);
    return { type: 'output', id: value.id, stream: value.stream, text, full: value.full === true || cut };
  }
  if (value.type !== 'result') return value;
  return readResult(describeResult(value));
}

type ResultMessage = Extract<SandboxMessage, { type: 'result' }>;

/** The result with its output and error location as they can be shown. */
function describeResult(result: ResultMessage): ResultMessage {
  const raw = result as Record<string, unknown>;
  const stdout = withinOutputLimit(result.stdout);
  const stderr = withinOutputLimit(typeof raw.stderr === 'string' ? raw.stderr : '');
  return {
    ...result,
    stdout: stdout.text,
    stderr: stderr.text,
    stdoutTruncated: raw.stdoutTruncated === true || stdout.cut,
    stderrTruncated: raw.stderrTruncated === true || stderr.cut,
    outputUnavailable: raw.outputUnavailable === true,
    line: readLine(raw.line),
    trace: readTrace(raw.trace),
  };
}

function readResult(value: ResultMessage): ResultMessage {
  if (isBoundedJson(value.actual, RETURN_VALUE_BOUNDS)) return value.unreadable ? { ...value, unreadable: false } : value;
  // A case that already failed keeps its own error.
  if (!value.ok && value.error !== null) return { ...value, actual: null, unreadable: false };
  return { ...value, ok: false, actual: null, error: UNUSABLE_RETURN_VALUE, unreadable: true };
}

/**
 * Hosts the Python worker in a hidden `<iframe sandbox="allow-scripts">`. The
 * frame has its own opaque origin, so the only link between it and the page
 * is postMessage. Removing the frame ends the worker inside it.
 */
export const createSandboxTransport: TransportFactory = (onMessage) => {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  frame.title = 'Python runner';
  frame.style.cssText = 'position:absolute;width:0;height:0;border:0;visibility:hidden';
  frame.src = SANDBOX_URL;

  const listener = (event: MessageEvent) => {
    // A sandboxed frame reports the origin "null"; the source check ties the
    // message to this frame.
    if (event.source !== frame.contentWindow || event.origin !== 'null') return;
    const message = readSandboxMessage(event.data);
    if (message) onMessage(message);
  };
  window.addEventListener('message', listener);
  document.body.appendChild(frame);

  return {
    // An opaque origin cannot be named as a target, hence '*'. The frame
    // checks that the sender is the app before acting on a message.
    post: (message) => frame.contentWindow?.postMessage(message, '*'),
    dispose: () => {
      window.removeEventListener('message', listener);
      frame.remove();
    },
  };
};
