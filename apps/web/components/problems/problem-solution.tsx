'use client';

import { useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react';
import {
  fetchProblemSolution,
  problemKeys,
  type ProblemProgressDto,
  type ProblemSolutionDto,
} from '../../lib/queries/problems';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { StatementBody } from './problem-statement';

interface ProblemSolutionProps {
  slug: string;
  /** The member's progress on the problem; undefined while it is unknown. */
  progress: ProblemProgressDto | undefined;
  /** True while the section can be neither opened nor closed. */
  disabled?: boolean;
}

/**
 * The official solution, collapsed until the member asks for it. Nothing is
 * requested before that. A member who has neither solved the problem nor
 * opened the solution before confirms first: that first view is recorded.
 */
export function ProblemSolution({ slug, progress, disabled = false }: ProblemSolutionProps) {
  const queryClient = useQueryClient();
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [solution, setSolution] = useState<ProblemSolutionDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = async () => {
    if (loading) return;
    setLoading(true);
    setFailed(false);
    try {
      const fetched = await fetchProblemSolution(slug);
      queryClient.setQueryData(problemKeys.progress(slug), fetched.progress);
      setSolution(fetched);
      setOpen(true);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    if (loading || disabled) return;
    if (open) return setOpen(false);
    if (solution) return setOpen(true);
    // Opens directly once the problem is solved or the view is already recorded.
    if (progress?.firstSolvedAt || progress?.solutionViewedAt) void load();
    else setConfirming(true);
  };

  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section aria-label="Solution" className="rounded-card border border-border-token bg-surface">
      <ConfirmDialog
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          void load();
        }}
        title="Show the solution before solving?"
        description="Opening the official solution before you have an accepted submission is recorded, once, and may be visible to the program admin."
        confirmLabel="Show solution"
        cancelLabel="Keep trying"
        confirmColor="primary"
      />
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-busy={loading}
          disabled={disabled}
          onClick={toggle}
          className="flex min-h-11 w-full items-center justify-between gap-3 rounded-card px-4 py-2 text-left font-sans text-xs font-semibold uppercase tracking-label text-fg-mute transition-colors hover:text-fg disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
        >
          Solution
          {loading ? (
            <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={1.5} />
          ) : (
            <Chevron aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </h2>
      {failed && (
        <div role="alert" className="border-t border-border-token p-4 font-sans text-sm text-fg-mute">
          <p>Could not load the solution.</p>
          <Button variant="ghost" size="sm" className="mt-3" disabled={loading} onClick={() => void load()}>
            Try again
          </Button>
        </div>
      )}
      <div id={panelId} hidden={!open || !solution}>
        {open && solution && (
          <div className="space-y-6 border-t border-border-token p-4">
            <pre
              data-testid="solution-code"
              tabIndex={0}
              aria-label="Solution code"
              className="overflow-x-auto rounded-input bg-surface-strong p-4 font-mono text-[13px] leading-relaxed text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <code>{solution.code}</code>
            </pre>
            <div data-testid="solution-explanation">
              <StatementBody source={solution.explanation} />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
