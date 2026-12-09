import { clsx } from 'clsx';
import { CASE_TIME_LIMIT_MS, type SubmissionDetail } from '@ics-select/shared';
import type { ProblemDto } from '../../lib/queries/problems';
import { formatArgs, formatValue } from '../../lib/problems/format';
import { Field } from './run-results';
import { verdictDisplay } from './submission-verdict';

/** What the verdict panel shows: a stored submission, or one that was judged but not stored. */
export type SubmissionResultData = Pick<SubmissionDetail, 'verdict' | 'passed' | 'total' | 'failedCase'>;

export function SubmissionResult({ problem, submission }: { problem: ProblemDto; submission: SubmissionResultData }) {
  const { verdict, failedCase } = submission;
  const style = verdictDisplay(verdict);
  const Icon = style.icon;
  return (
    <div data-testid="submission-result" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p data-testid="verdict" className={clsx('inline-flex items-center gap-2 font-sans text-lg font-semibold', style.text)}>
          <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.5} />
          {style.label}
        </p>
        <p className="font-mono text-xs text-fg-mute">
          {submission.passed}/{submission.total} cases passed
        </p>
      </div>

      {failedCase && (
        <div
          data-testid="failed-case"
          className={clsx('rounded-card border border-l-[3px] border-border-token bg-surface p-4', style.border)}
        >
          <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">
            Case {failedCase.index + 1} · first failing case
          </h3>
          <dl className="mt-3 space-y-2">
            <Field label="Input">{formatArgs(problem.params, failedCase.args)}</Field>
            <Field label="Expected">{formatValue(failedCase.expected)}</Field>
            {verdict === 'WRONG_ANSWER' && !failedCase.actualOmitted && (
              <Field label="Output">{formatValue(failedCase.actual)}</Field>
            )}
          </dl>
          {verdict === 'WRONG_ANSWER' && failedCase.actualOmitted && (
            <p className="mt-3 font-sans text-sm text-fg-soft">The output was too large to keep.</p>
          )}
          {failedCase.error && (
            <pre
              data-testid="case-error"
              className="mt-3 overflow-x-auto whitespace-pre-wrap rounded-input bg-danger-soft p-3 font-mono text-[13px] leading-relaxed text-fg"
            >
              {failedCase.error}
            </pre>
          )}
          {verdict === 'TIME_LIMIT_EXCEEDED' && (
            <p className="mt-3 font-sans text-sm text-fg-soft">
              Execution was stopped after {CASE_TIME_LIMIT_MS / 1000} seconds.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
