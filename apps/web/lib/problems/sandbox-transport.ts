import { isBoundedJson, type ForbiddenConstructRule, type JsonBounds, type JsonValue } from '@ics-select/shared';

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

/** Sandbox -> page. */
export type SandboxMessage =
  | { type: 'ready' }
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

/** Checks the envelope of a message. The `actual` of a result is checked by `readSandboxMessage`. */
function isSandboxEnvelope(value: unknown): value is SandboxMessage {
  if (typeof value !== 'object' || value === null) return false;
  const m = value as Record<string, unknown>;
  switch (m.type) {
    case 'ready':
      return true;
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
 * `unreadable`: the case then has no result to judge.
 */
export function readSandboxMessage(value: unknown): SandboxMessage | null {
  if (!isSandboxEnvelope(value)) return null;
  if (value.type !== 'result') return value;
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
