import { clsx } from 'clsx';
import { CheckCircle2 } from 'lucide-react';
import { VERDICT_LABELS, type SubmissionSummary } from '@ics-select/shared';
import { formatRelativeFromIso } from '../../lib/format/time';
import { Button } from '../ui/button';
import { VERDICT_STYLE } from './run-results';

interface SubmissionHistoryProps {
  submissions: SubmissionSummary[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** The submission currently shown in the editor, if any. */
  openId: string | null;
  disabled: boolean;
  onOpen: (submission: SubmissionSummary) => void;
  /** Set when opening a submission failed. */
  openError: string | null;
  /** How the member solved the problem, shown beside the heading; null while it is not solved. */
  solved?: string | null;
}

const NOTE = 'font-sans text-sm text-fg-mute';

function formatElapsed(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The member's own submissions for the problem, newest first. Opening one loads its code. */
export function SubmissionHistory({
  submissions, isLoading, isError, onRetry, openId, disabled, onOpen, openError, solved,
}: SubmissionHistoryProps) {
  return (
    <section aria-label="Submissions" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Submissions</h2>
        {solved && (
          <p data-testid="solved-status" className="inline-flex items-center gap-1.5 font-sans text-xs font-semibold text-success">
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" strokeWidth={1.5} />
            {solved}
          </p>
        )}
      </div>
      {openError && (
        <p role="alert" className="rounded-card border border-border-token border-l-[3px] border-l-danger bg-surface p-4 font-sans text-sm text-fg-soft">
          {openError}
        </p>
      )}
      {isLoading ? (
        <p role="status" className={NOTE}>Loading submissions…</p>
      ) : isError || !Array.isArray(submissions) ? (
        <div role="alert" className={NOTE}>
          <p>Could not load your submissions.</p>
          <Button variant="ghost" size="sm" className="mt-3" onClick={onRetry}>
            Try again
          </Button>
        </div>
      ) : submissions.length === 0 ? (
        <p className={NOTE}>No submissions yet. Submit your code to run it against every case.</p>
      ) : (
        <ul className="overflow-hidden rounded-card border border-border-token bg-surface">
          {submissions.map((s) => {
            const style = VERDICT_STYLE[s.verdict];
            const Icon = style.icon;
            const open = s.id === openId;
            return (
              <li key={s.id} className="border-b border-border-token last:border-b-0">
                <button
                  type="button"
                  data-testid="submission-row"
                  data-verdict={s.verdict}
                  aria-current={open ? 'true' : undefined}
                  disabled={disabled}
                  onClick={() => onOpen(s)}
                  className={clsx(
                    'flex min-h-11 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 text-left transition-colors',
                    'hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                    'disabled:cursor-not-allowed disabled:opacity-50',
                    open && 'bg-surface-hover',
                  )}
                >
                  <span className={clsx('inline-flex items-center gap-2 font-sans text-sm font-semibold', style.text)}>
                    <Icon aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                    {VERDICT_LABELS[s.verdict]}
                  </span>
                  <span className="flex items-center gap-4 font-mono text-xs tabular-nums text-fg-mute">
                    <span>{s.passed}/{s.total}</span>
                    <span>{formatElapsed(s.elapsedMs)}</span>
                    <time dateTime={s.createdAt} title={new Date(s.createdAt).toLocaleString()}>
                      {formatRelativeFromIso(s.createdAt)}
                    </time>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
