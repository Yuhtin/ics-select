// Code judge domain: the execution contract (CodeRunner) and the pure judging
// logic. Where the member's code ran is irrelevant here — any runner that
// honours the contract is judged by the same functions.

export const VERDICTS = ['ACCEPTED', 'WRONG_ANSWER', 'TIME_LIMIT_EXCEEDED', 'RUNTIME_ERROR'] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  ACCEPTED: 'Accepted',
  WRONG_ANSWER: 'Wrong Answer',
  TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
  RUNTIME_ERROR: 'Runtime Error',
};

// How an obtained output is compared with the expected one. Declared per
// problem; only exact structural equality exists today.
export const COMPARISON_MODES = ['EXACT'] as const;
export type ComparisonMode = (typeof COMPARISON_MODES)[number];

export const PROBLEM_LANGUAGES = ['python'] as const;
export type ProblemLanguage = (typeof PROBLEM_LANGUAGES)[number];

// Fixed per-case wall-clock limit. Generous on purpose: it exists to stop
// code that never finishes, not to tell complexity classes apart.
export const CASE_TIME_LIMIT_MS = 10_000;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface ProblemParam {
  name: string;
  type: string;
}

/** What a runner needs to know about a problem to call the member's function. */
export interface ProblemSignature {
  functionName: string;
  params: ProblemParam[];
}

/** Result of executing one case. `actual` is the function's return value. */
export interface CaseExecution {
  actual: JsonValue;
  stdout: string;
  error: string | null;
  timedOut: boolean;
  elapsedMs: number;
}

export interface RunRequest {
  code: string;
  language: ProblemLanguage;
  problem: ProblemSignature;
  /** One entry per case: the positional arguments, in declared param order. */
  cases: ReadonlyArray<{ args: JsonValue[] }>;
}

/**
 * Executes code against cases, in order. Returns one CaseExecution per case
 * it ran; it may stop early after a case that errored or timed out, in which
 * case the result is shorter than `cases`.
 */
export interface CodeRunner {
  run(request: RunRequest): Promise<CaseExecution[]>;
  /** Optional warm-up so the first run starts faster. */
  prepare?(): void;
}

export type CaseStatus = 'PASSED' | Exclude<Verdict, 'ACCEPTED'> | 'NOT_RUN';

export interface CaseJudgement {
  index: number;
  status: CaseStatus;
  actual: JsonValue;
  stdout: string;
  error: string | null;
  elapsedMs: number;
}

export interface Judgement {
  verdict: Verdict;
  passed: number;
  total: number;
  /** Index of the first failing case, or null when every case passed. */
  failedIndex: number | null;
  cases: CaseJudgement[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

export function outputsMatch(expected: unknown, actual: unknown, mode: ComparisonMode): boolean {
  switch (mode) {
    case 'EXACT':
      return deepEqual(expected, actual);
  }
}

const NOT_RUN = (index: number): CaseJudgement => ({
  index, status: 'NOT_RUN', actual: null, stdout: '', error: null, elapsedMs: 0,
});

/**
 * Judges executions against expected outputs, in case order, stopping at the
 * first failure: every case after it is NOT_RUN, whether or not the runner
 * executed it.
 */
export function judge(
  cases: ReadonlyArray<{ expected: unknown }>,
  executions: ReadonlyArray<CaseExecution>,
  mode: ComparisonMode,
): Judgement {
  const out: CaseJudgement[] = [];
  let failedIndex: number | null = null;
  let verdict: Verdict = 'ACCEPTED';

  cases.forEach((c, index) => {
    if (failedIndex !== null) {
      out.push(NOT_RUN(index));
      return;
    }
    const ex = executions[index];
    let status: CaseStatus;
    if (!ex) status = 'RUNTIME_ERROR';
    else if (ex.timedOut) status = 'TIME_LIMIT_EXCEEDED';
    else if (ex.error !== null) status = 'RUNTIME_ERROR';
    else status = outputsMatch(c.expected, ex.actual, mode) ? 'PASSED' : 'WRONG_ANSWER';

    if (status !== 'PASSED') {
      failedIndex = index;
      verdict = status;
    }
    out.push({
      index,
      status,
      actual: ex?.actual ?? null,
      stdout: ex?.stdout ?? '',
      error: ex ? ex.error : 'No result was returned for this case.',
      elapsedMs: ex?.elapsedMs ?? 0,
    });
  });

  return {
    verdict,
    passed: out.filter((c) => c.status === 'PASSED').length,
    total: cases.length,
    failedIndex,
    cases: out,
  };
}
