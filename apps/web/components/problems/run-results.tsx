import { clsx } from 'clsx';
import { AlertTriangle, Ban, CheckCircle2, Clock, XCircle, type LucideIcon } from 'lucide-react';
import {
  CASE_TIME_LIMIT_MS,
  VERDICT_LABELS,
  judgeCase,
  type CaseExecution,
  type CaseJudgement,
  type CaseOutput,
  type CaseStatus,
  type JsonValue,
  type Judgement,
  type Verdict,
} from '@ics-select/shared';
import type { ProblemDto } from '../../lib/queries/problems';
import { displayArgs, displayText, displayValue } from '../../lib/problems/format';
import { CODE_TEXT, CaseStreams, ErrorLocation } from './case-output';

/**
 * The member's own case as it ran, or why it has no result. It has no expected
 * output, so it is never judged.
 */
export type CustomCaseResult =
  | { args: JsonValue[]; execution: CaseExecution; failure?: undefined }
  | { args: JsonValue[]; failure: string; execution?: undefined };

type GoToLine = (line: number) => void;
type Failure = Exclude<CaseStatus, 'PASSED' | 'WRONG_ANSWER' | 'NOT_RUN'>;

export const VERDICT_STYLE: Record<Verdict, { icon: LucideIcon; text: string; border: string }> = {
  ACCEPTED: { icon: CheckCircle2, text: 'text-success', border: 'border-success' },
  WRONG_ANSWER: { icon: XCircle, text: 'text-danger', border: 'border-danger' },
  RUNTIME_ERROR: { icon: AlertTriangle, text: 'text-danger', border: 'border-danger' },
  TIME_LIMIT_EXCEEDED: { icon: Clock, text: 'text-warn', border: 'border-warn' },
  CONSTRAINT_VIOLATED: { icon: Ban, text: 'text-danger', border: 'border-danger' },
};

const STATUS_LABEL: Record<CaseStatus, string> = {
  PASSED: 'Passed',
  NOT_RUN: 'Not run',
  WRONG_ANSWER: VERDICT_LABELS.WRONG_ANSWER,
  RUNTIME_ERROR: VERDICT_LABELS.RUNTIME_ERROR,
  TIME_LIMIT_EXCEEDED: VERDICT_LABELS.TIME_LIMIT_EXCEEDED,
  CONSTRAINT_VIOLATED: VERDICT_LABELS.CONSTRAINT_VIOLATED,
};

export function Field({ label, children }: { label: string; children: string }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-baseline gap-3">
      <dt className="font-sans text-xs text-fg-mute">{label}</dt>
      <dd className="code-text overflow-x-auto whitespace-pre font-mono text-[13px] text-fg">{children}</dd>
    </div>
  );
}

/** What a case wrote, and how it ended when it did not return: the error, the broken rule or the time limit. */
function CaseDiagnostics({
  status, output, message, onGoToLine,
}: {
  status: CaseStatus;
  output: CaseOutput;
  message: string | null;
  onGoToLine?: GoToLine;
}) {
  return (
    <>
      <CaseStreams output={output} />
      {status === 'RUNTIME_ERROR' && message && (
        <>
          <pre
            data-testid="case-error"
            className={`${CODE_TEXT} mt-3 overflow-x-auto whitespace-pre-wrap rounded-input bg-danger-soft p-3 text-fg`}
          >
            {displayText(message)}
          </pre>
          <ErrorLocation output={output} onGoToLine={onGoToLine} />
        </>
      )}
      {status === 'CONSTRAINT_VIOLATED' && message && (
        <>
          <p data-testid="case-violation" className="mt-3 rounded-input bg-danger-soft p-3 font-sans text-sm leading-relaxed text-fg">
            {displayText(message)}
          </p>
          <ErrorLocation output={output} onGoToLine={onGoToLine} />
        </>
      )}
      {status === 'TIME_LIMIT_EXCEEDED' && (
        <>
          <p className="mt-3 font-sans text-sm text-fg-soft">
            Execution was stopped after {CASE_TIME_LIMIT_MS / 1000} seconds.
          </p>
          <p data-testid="partial-output-note" className="mt-1 font-sans text-xs text-fg-mute">
            Output printed just before the limit may not be shown.
          </p>
        </>
      )}
    </>
  );
}

function CaseRow({ problem, result, onGoToLine }: { problem: ProblemDto; result: CaseJudgement; onGoToLine?: GoToLine }) {
  const example = problem.examples[result.index];
  const { status } = result;
  const failed = status !== 'PASSED' && status !== 'NOT_RUN';
  return (
    <li
      data-testid="case-result"
      data-status={status}
      className={clsx(
        'rounded-card border border-border-token bg-surface p-4',
        failed && ['border-l-[3px]', VERDICT_STYLE[status].border],
        status === 'NOT_RUN' && 'opacity-60',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Case {result.index + 1}</h3>
        <span
          className={clsx(
            'inline-flex items-center gap-1.5 font-sans text-xs font-semibold',
            status === 'PASSED' && 'text-success',
            status === 'NOT_RUN' && 'text-fg-mute',
            failed && VERDICT_STYLE[status].text,
          )}
        >
          {status === 'PASSED' && <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />}
          {STATUS_LABEL[status]}
        </span>
      </div>
      <dl className="mt-3 space-y-2">
        <Field label="Input">{displayArgs(problem.params, example.args)}</Field>
        <Field label="Expected">{displayValue(example.expected)}</Field>
        {(status === 'PASSED' || status === 'WRONG_ANSWER') && <Field label="Output">{displayValue(result.actual)}</Field>}
      </dl>
      <CaseDiagnostics status={status} output={result} message={result.error} onGoToLine={onGoToLine} />
    </li>
  );
}

/** The member's own case: its input, then what it returned or how it ended. No pass or fail mark. */
function CustomCaseRow({ problem, result, onGoToLine }: { problem: ProblemDto; result: CustomCaseResult; onGoToLine?: GoToLine }) {
  const { args, execution } = result;
  if (!execution) {
    // The case has no result: the examples above keep theirs.
    return (
      <li
        data-testid="custom-case-result"
        data-status="NOT_COMPLETED"
        className="rounded-card border border-border-token border-l-[3px] border-l-warn bg-surface p-4"
      >
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Custom case</h3>
          <span className="font-sans text-xs font-semibold text-warn">No result</span>
        </div>
        <dl className="mt-3 space-y-2">
          <Field label="Input">{displayArgs(problem.params, args)}</Field>
        </dl>
        <p data-testid="custom-case-failure" className="mt-3 font-sans text-sm leading-relaxed text-fg-soft">
          {displayText(result.failure)}
        </p>
      </li>
    );
  }
  // With nothing to compare against, a case that returned is neither passed nor wrong.
  const outcome = judgeCase(null, execution, 'EXACT');
  const failure: Failure | null = outcome === 'PASSED' || outcome === 'WRONG_ANSWER' ? null : outcome;
  return (
    <li
      data-testid="custom-case-result"
      data-status={failure ?? 'RETURNED'}
      className={clsx(
        'rounded-card border border-border-token bg-surface p-4',
        failure && ['border-l-[3px]', VERDICT_STYLE[failure].border],
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Custom case</h3>
        {failure && (
          <span className={clsx('font-sans text-xs font-semibold', VERDICT_STYLE[failure].text)}>{STATUS_LABEL[failure]}</span>
        )}
      </div>
      <dl className="mt-3 space-y-2">
        <Field label="Input">{displayArgs(problem.params, args)}</Field>
        {!failure && <Field label="Returned">{displayValue(execution.actual)}</Field>}
      </dl>
      <CaseDiagnostics
        status={failure ?? 'PASSED'}
        output={execution}
        message={failure === 'CONSTRAINT_VIOLATED' ? (execution.violation ?? null) : execution.error}
        onGoToLine={onGoToLine}
      />
    </li>
  );
}

interface RunResultsProps {
  problem: ProblemDto;
  judgement: Judgement;
  /** The member's own case, when one ran with the examples. */
  custom?: CustomCaseResult | null;
  /** Moves the editor's cursor to a line of the code. */
  onGoToLine?: GoToLine;
}

export function RunResults({ problem, judgement, custom, onGoToLine }: RunResultsProps) {
  const style = VERDICT_STYLE[judgement.verdict];
  const Icon = style.icon;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p data-testid="verdict" className={clsx('inline-flex items-center gap-2 font-sans text-lg font-semibold', style.text)}>
          <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />
          {VERDICT_LABELS[judgement.verdict]}
        </p>
        <p className="font-mono text-xs text-fg-mute">
          {judgement.passed}/{judgement.total} cases passed
        </p>
      </div>
      <ul className="space-y-3">
        {judgement.cases.map((c) => <CaseRow key={c.index} problem={problem} result={c} onGoToLine={onGoToLine} />)}
        {custom && <CustomCaseRow problem={problem} result={custom} onGoToLine={onGoToLine} />}
      </ul>
    </div>
  );
}
