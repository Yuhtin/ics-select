// Code judge domain: the execution contract (CodeRunner) and the pure judging
// logic. Where the member's code ran is irrelevant here — any runner that
// honours the contract is judged by the same functions.

export const VERDICTS = [
  'ACCEPTED',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'RUNTIME_ERROR',
  'CONSTRAINT_VIOLATED',
] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABELS: Record<Verdict, string> = {
  ACCEPTED: 'Accepted',
  WRONG_ANSWER: 'Wrong Answer',
  TIME_LIMIT_EXCEEDED: 'Time Limit Exceeded',
  RUNTIME_ERROR: 'Runtime Error',
  CONSTRAINT_VIOLATED: 'Constraint Violated',
};

// How an obtained output is compared with the expected one. Declared per
// problem.
// - EXACT: same structure, lists in the same order.
// - ANY_ORDER_OUTER: the outermost list is a multiset; its elements are
//   compared exactly.
// - ANY_ORDER_NESTED: every list, at any depth, is a multiset.
// ANY_ORDER_NESTED ignores order inside inner lists too, so problems whose
// inner lists are ordered (intervals, edges, coordinates, pairs) must use
// ANY_ORDER_OUTER.
// A multiset keeps duplicates: [1, 1, 2] matches [1, 2, 1] but not [1, 2].
// In every mode a number is compared by value (2 and 2.0 are the same) and
// a boolean never equals a number.
export const COMPARISON_MODES = ['EXACT', 'ANY_ORDER_OUTER', 'ANY_ORDER_NESTED'] as const;
export type ComparisonMode = (typeof COMPARISON_MODES)[number];

export const PROBLEM_LANGUAGES = ['python'] as const;
export type ProblemLanguage = (typeof PROBLEM_LANGUAGES)[number];

// Fixed per-case wall-clock limit. Generous on purpose: it exists to stop
// code that never finishes, not to tell complexity classes apart.
export const CASE_TIME_LIMIT_MS = 10_000;

// Most UTF-16 code units a case keeps of each output stream. The runner
// stops keeping text past it, cutting between characters, and marks the
// stream as truncated.
export const CASE_OUTPUT_MAX_LENGTH = 20_000;

export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

export interface ProblemParam {
  name: string;
  type: string;
}

// What a forbidden-construct rule looks at in the member's code:
//   operator  — binary, augmented-assignment and unary operators, named as in
//               Python's ast module ("Div", "FloorDiv", "Add", "Sub", "USub")
//   call      — any call of a function or method with that name, whatever
//               it is called on: "prod" matches `prod(...)`, `math.prod(...)`
//               and `obj.prod(...)`
//   import    — imported modules: `import operator`, `from operator import x`
//   attribute — attribute names, accessed directly (`a.__truediv__`) or
//               named in a string literal (`getattr(a, "__truediv__")`)
export const FORBIDDEN_CONSTRUCT_KINDS = ['operator', 'call', 'import', 'attribute'] as const;
export type ForbiddenConstructKind = (typeof FORBIDDEN_CONSTRUCT_KINDS)[number];

// Operator names an `operator` rule may use: the ast classes of Python's
// binary/augmented-assignment operators and unary operators.
export const PYTHON_OPERATOR_NAMES = [
  'Add', 'Sub', 'Mult', 'MatMult', 'Div', 'FloorDiv', 'Mod', 'Pow',
  'LShift', 'RShift', 'BitOr', 'BitXor', 'BitAnd',
  'UAdd', 'USub', 'Not', 'Invert',
] as const;

export interface ForbiddenConstructRule {
  kind: ForbiddenConstructKind;
  names: string[];
  /** Shown to the member when the rule is broken. English. */
  message: string;
}

/** Rules a problem declares on top of producing the right output. */
export interface ProblemConstraints {
  /** Code constructs the solution may not contain. Checked before running. */
  forbidden?: ForbiddenConstructRule[];
  /** Names of the params whose argument the function must leave unchanged. */
  immutableParams?: string[];
}

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** The value as ProblemConstraints when it has that shape, otherwise null. */
export function parseProblemConstraints(value: unknown): ProblemConstraints | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const { forbidden, immutableParams } = value as Record<string, unknown>;
  const rulesOk =
    forbidden === undefined ||
    (Array.isArray(forbidden) &&
      forbidden.every(
        (r) =>
          typeof r === 'object' &&
          r !== null &&
          (FORBIDDEN_CONSTRUCT_KINDS as readonly unknown[]).includes(r.kind) &&
          isStringArray(r.names) &&
          typeof r.message === 'string',
      ));
  const paramsOk = immutableParams === undefined || isStringArray(immutableParams);
  return rulesOk && paramsOk ? (value as ProblemConstraints) : null;
}

/** What a runner needs to know about a problem to call the member's function. */
export interface ProblemSignature {
  functionName: string;
  params: ProblemParam[];
  constraints?: ProblemConstraints | null;
}

/** A call in the member's code that an error passed through. */
export interface TraceFrame {
  /** Line in the member's code, counted from 1 as the editor does. */
  line: number;
  /** Name of the function, or `<module>` outside any function. */
  name: string;
}

/** What a case wrote and where its error points, besides its result. */
export interface CaseOutput {
  /** What the code wrote to the standard output. */
  stdout: string;
  /** What the code wrote to the standard error stream. */
  stderr?: string;
  /** Whether a stream was cut at CASE_OUTPUT_MAX_LENGTH. */
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
  /** True when what the case wrote could not be read back; both streams are then empty. */
  outputUnavailable?: boolean;
  /** Line of the member's code the error or the broken rule points at. */
  errorLine?: number | null;
  /** The calls in the member's code that led to the error, outermost first. */
  errorTrace?: TraceFrame[];
}

/** Result of executing one case. `actual` is the function's return value. */
export interface CaseExecution extends CaseOutput {
  actual: JsonValue;
  error: string | null;
  timedOut: boolean;
  elapsedMs: number;
  /** Message of the problem constraint this case broke, if any. */
  violation?: string | null;
  /**
   * True when the case produced no result of the member's code: the runner
   * was released or stopped, or the returned value could not be read.
   * `error` then describes what happened. Such a case has no verdict.
   */
  aborted?: boolean;
}

/** The first execution that ended without a result of the member's code, if any. */
export function findAborted(executions: ReadonlyArray<CaseExecution>): CaseExecution | undefined {
  return executions.find((e) => e.aborted === true);
}

export interface RunRequest {
  code: string;
  language: ProblemLanguage;
  problem: ProblemSignature;
  /** One entry per case: the positional arguments, in declared param order. */
  cases: ReadonlyArray<{ args: JsonValue[] }>;
  /**
   * Called after each case. Returning true ends the run: the remaining cases
   * are not executed. Callers pass a predicate built on `judgeCase`.
   */
  stopWhen?: (execution: CaseExecution, index: number) => boolean;
  /**
   * Called when the run starts waiting for the language runtime (`loading`)
   * and when it starts executing cases (`running`). A runner whose runtime is
   * already up reports `running` only.
   */
  onPhase?: (phase: RunPhase) => void;
}

export type RunPhase = 'loading' | 'running';

/**
 * Executes code against cases, in order. Returns one CaseExecution per case
 * it ran. It stops after a case that errored, timed out, broke a constraint
 * or satisfied `stopWhen`, in which case the result is shorter than `cases`.
 */
export interface CodeRunner {
  run(request: RunRequest): Promise<CaseExecution[]>;
  /** Optional warm-up so the first run starts faster. */
  prepare?(): void;
  /** Releases whatever the runner holds. The next run starts from scratch. */
  dispose?(): void;
}

export type CaseStatus = 'PASSED' | Exclude<Verdict, 'ACCEPTED'> | 'NOT_RUN';

export interface CaseJudgement extends CaseOutput {
  index: number;
  status: CaseStatus;
  actual: JsonValue;
  /** Interpreter message, or the broken rule's message when CONSTRAINT_VIOLATED. */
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

// Number of list levels, from the outermost, whose order is ignored.
const UNORDERED_DEPTH: Record<ComparisonMode, number> = {
  EXACT: 0,
  ANY_ORDER_OUTER: 1,
  ANY_ORDER_NESTED: Infinity,
};

// Thrown for a value with no JSON form (NaN, ±Infinity, undefined, ...).
const NOT_JSON = Symbol('not-json');

/**
 * Canonical text of a JSON value: two values match under a mode exactly when
 * their canonical texts are equal. Object keys are sorted; the elements of a
 * list whose order is ignored are sorted by their own canonical text, which
 * turns multiset equality into string equality.
 */
function canonical(value: unknown, unorderedDepth: number): string {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'boolean':
      return value ? 'true' : 'false';
    case 'number':
      if (!Number.isFinite(value)) throw NOT_JSON;
      // One text per numeric value: 2 and 2.0 are the same number, and so are 0 and -0.
      return String(value === 0 ? 0 : value);
    case 'string':
      return JSON.stringify(value);
    case 'object': {
      if (Array.isArray(value)) {
        const items = Array.from(value, (item) => canonical(item, unorderedDepth - 1));
        if (unorderedDepth > 0) items.sort();
        return `[${items.join(',')}]`;
      }
      // An object is not a list level: only ANY_ORDER_NESTED reaches the lists inside it.
      const inner = unorderedDepth === Infinity ? Infinity : 0;
      const record = value as Record<string, unknown>;
      const entries = Object.keys(record)
        .sort()
        .map((key) => `${JSON.stringify(key)}:${canonical(record[key], inner)}`);
      return `{${entries.join(',')}}`;
    }
    default:
      throw NOT_JSON;
  }
}

/** Whether `actual` matches `expected` under `mode`. A value with no JSON form matches nothing. */
export function outputsMatch(expected: unknown, actual: unknown, mode: ComparisonMode): boolean {
  // A list never matches a non-list or a list of another length, in any mode.
  const expectedIsList = Array.isArray(expected);
  if (expectedIsList !== Array.isArray(actual)) return false;
  if (expectedIsList && expected.length !== (actual as unknown[]).length) return false;

  const depth = UNORDERED_DEPTH[mode];
  try {
    return canonical(expected, depth) === canonical(actual, depth);
  } catch (err) {
    // A value nested past what the call stack can walk is not a match either.
    if (err === NOT_JSON || err instanceof RangeError) return false;
    throw err;
  }
}

/** Status of one executed case. A missing execution is a RUNTIME_ERROR. */
export function judgeCase(
  expected: unknown,
  execution: CaseExecution | undefined,
  mode: ComparisonMode,
): Exclude<CaseStatus, 'NOT_RUN'> {
  if (!execution) return 'RUNTIME_ERROR';
  if (execution.timedOut) return 'TIME_LIMIT_EXCEEDED';
  if (execution.violation) return 'CONSTRAINT_VIOLATED';
  if (execution.error !== null) return 'RUNTIME_ERROR';
  return outputsMatch(expected, execution.actual, mode) ? 'PASSED' : 'WRONG_ANSWER';
}

function caseMessage(status: CaseStatus, ex: CaseExecution | undefined): string | null {
  if (!ex) return 'No result was returned for this case.';
  return status === 'CONSTRAINT_VIOLATED' ? (ex.violation ?? null) : ex.error;
}

/** The output fields of an execution, leaving out the ones it does not carry. */
export function caseOutput(ex: CaseOutput | undefined): CaseOutput {
  return {
    stdout: ex?.stdout ?? '',
    ...(ex?.stderr && { stderr: ex.stderr }),
    ...(ex?.stdoutTruncated && { stdoutTruncated: true }),
    ...(ex?.stderrTruncated && { stderrTruncated: true }),
    ...(ex?.outputUnavailable && { outputUnavailable: true }),
    ...(typeof ex?.errorLine === 'number' && { errorLine: ex.errorLine }),
    ...(ex?.errorTrace?.length && { errorTrace: ex.errorTrace }),
  };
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
    const status = judgeCase(c.expected, ex, mode);

    if (status !== 'PASSED') {
      failedIndex = index;
      verdict = status;
    }
    out.push({
      index,
      status,
      actual: ex?.actual ?? null,
      ...caseOutput(ex),
      error: caseMessage(status, ex),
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
