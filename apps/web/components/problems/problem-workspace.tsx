'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2, Play, Send } from 'lucide-react';
import {
  buildSubmissionInput,
  judge,
  judgeCase,
  type JsonValue,
  type Judgement,
  type SubmissionSummary,
} from '@ics-select/shared';
import {
  createSubmission,
  fetchProblemBattery,
  fetchSubmission,
  problemKeys,
  useSubmissions,
  type ProblemDto,
} from '../../lib/queries/problems';
import { getCodeRunner } from '../../lib/problems/code-runner';
import { Button } from '../ui/button';
import { StudioPageHeader } from '../member/studio-page-header';
import { ProblemStatement } from './problem-statement';
import { RunResults } from './run-results';
import { SubmissionHistory } from './submission-history';
import { SubmissionResult, type SubmissionResultData } from './submission-result';

const EditorFallback = () => (
  <div role="status" className="flex min-h-[320px] items-center justify-center font-sans text-sm text-fg-mute">
    Loading editor…
  </div>
);

// CodeMirror is only downloaded when a problem page is opened.
const CodeEditor = dynamic(() => import('./code-editor'), { ssr: false, loading: EditorFallback });

const DIFFICULTY_LABEL = { EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard' } as const;
const LANGUAGE_LABEL = { python: 'Python 3' } as const;
// Matches the `lg:` breakpoint of the grid below.
const EDITOR_LAYOUT_QUERY = '(min-width: 1024px)';
// A problem's battery changes only when its content is seeded again.
const BATTERY_STALE_MS = 5 * 60_000;

type Activity = 'run' | 'submit' | 'open';
type Case = { args: JsonValue[]; expected: JsonValue };

/** What the Results section shows. */
type ResultView =
  | { kind: 'run'; judgement: Judgement }
  // `stored` is false when the result was judged but could not be saved.
  | { kind: 'submission'; submission: SubmissionResultData; stored: boolean; fromHistory: boolean };

const IDLE_HINT = 'Run your code against the examples, or submit it to check every case.';
const ACTIVITY_HINT: Record<Activity, string> = {
  run: 'Running your code against the examples…',
  submit: 'Running your code against every case…',
  open: 'Opening the submission…',
};

const ALERT = 'rounded-card border border-border-token border-l-[3px] bg-surface p-4 font-sans text-sm text-fg-soft';

export function ProblemWorkspace({ problem }: { problem: ProblemDto }) {
  const queryClient = useQueryClient();
  const code = useRef(problem.starterCode);
  // The editor reads its document once; a new revision remounts it with new code.
  const [editorDoc, setEditorDoc] = useState({ code: problem.starterCode, revision: 0 });
  const [activity, setActivity] = useState<Activity | null>(null);
  const [view, setView] = useState<ResultView | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const history = useSubmissions(problem.slug);
  const busy = activity !== null;

  useEffect(() => {
    const runner = getCodeRunner();
    // Warm up only where the two-column editor layout is shown; elsewhere the
    // interpreter loads on the first Run.
    if (window.matchMedia(EDITOR_LAYOUT_QUERY).matches) runner.prepare?.();
    // Leaving the page releases the interpreter.
    return () => runner.dispose?.();
  }, []);

  /** Executes `source` against `cases` in order, stopping at the first one that does not pass. */
  const execute = async (source: string, cases: Case[]): Promise<Judgement> => {
    const executions = await getCodeRunner().run({
      code: source,
      language: problem.language,
      problem: {
        functionName: problem.functionName,
        params: problem.params,
        ...(problem.constraints && { constraints: problem.constraints }),
      },
      cases: cases.map((c) => ({ args: c.args })),
      // Nothing runs past the first case that does not pass.
      stopWhen: (execution, index) => judgeCase(cases[index].expected, execution, problem.comparison) !== 'PASSED',
    });
    return judge(cases, executions, problem.comparison);
  };

  const fail = (err: unknown, fallback: string) => {
    setView(null);
    setRunError(err instanceof Error ? err.message : fallback);
  };

  const run = async () => {
    if (busy) return;
    setActivity('run');
    setRunError(null);
    try {
      // Run judges the example cases only and stores nothing.
      setView({ kind: 'run', judgement: await execute(code.current, problem.examples) });
    } catch (err) {
      fail(err, 'Could not run your code.');
    } finally {
      setActivity(null);
    }
  };

  const submit = async () => {
    if (busy) return;
    setActivity('submit');
    setRunError(null);
    setOpenError(null);
    const source = code.current;
    try {
      const { cases } = await queryClient.fetchQuery({
        queryKey: problemKeys.battery(problem.slug),
        queryFn: () => fetchProblemBattery(problem.slug),
        staleTime: BATTERY_STALE_MS,
      });
      const judgement = await execute(source, cases);
      const input = buildSubmissionInput(source, problem.language, judgement);
      try {
        const stored = await createSubmission(problem.slug, input);
        queryClient.setQueryData(problemKeys.submission(problem.slug, stored.id), stored);
        setOpenId(stored.id);
        setView({ kind: 'submission', submission: stored, stored: true, fromHistory: false });
        await queryClient.invalidateQueries({ queryKey: problemKeys.submissions(problem.slug), exact: true });
      } catch {
        // The verdict is still shown; only the record is missing.
        const failing = input.failedCase ? cases[input.failedCase.index] : undefined;
        const failedCase = input.failedCase && failing ? { ...input.failedCase, ...failing } : null;
        setOpenId(null);
        setView({ kind: 'submission', submission: { ...input, failedCase }, stored: false, fromHistory: false });
      }
    } catch (err) {
      fail(err, 'Could not submit your code.');
    } finally {
      setActivity(null);
    }
  };

  /** Loads a past submission: its code goes to the editor, its result to the panel. */
  const openSubmission = async (summary: SubmissionSummary) => {
    if (busy) return;
    setActivity('open');
    setOpenError(null);
    try {
      const submission = await queryClient.fetchQuery({
        queryKey: problemKeys.submission(problem.slug, summary.id),
        queryFn: () => fetchSubmission(problem.slug, summary.id),
        // A stored submission never changes.
        staleTime: Infinity,
      });
      code.current = submission.code;
      setEditorDoc((d) => ({ code: submission.code, revision: d.revision + 1 }));
      setOpenId(submission.id);
      setRunError(null);
      setView({ kind: 'submission', submission, stored: true, fromHistory: true });
    } catch {
      setOpenError('Could not open this submission.');
    } finally {
      setActivity(null);
    }
  };

  return (
    <div className="space-y-8">
      <StudioPageHeader
        eyebrow={['Problem', problem.difficulty && DIFFICULTY_LABEL[problem.difficulty]].filter(Boolean).join(' · ')}
        title={problem.title}
        action={
          problem.sourceUrl && (
            <a
              href={problem.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-input font-sans text-sm text-fg-soft underline decoration-1 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Original problem
              <ExternalLink aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            </a>
          )
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
        <ProblemStatement problem={problem} />

        <div className="min-w-0 space-y-6">
          <section aria-label="Editor" className="overflow-hidden rounded-card border border-border-token bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-border-token px-4 py-2">
              <span className="font-mono text-[11px] uppercase tracking-label text-fg-mute">
                {LANGUAGE_LABEL[problem.language]}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={run}
                  disabled={busy}
                  aria-busy={activity === 'run'}
                  className="min-h-9"
                >
                  {activity === 'run' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Play aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  {activity === 'run' ? 'Running…' : 'Run'}
                </Button>
                <Button size="sm" onClick={submit} disabled={busy} aria-busy={activity === 'submit'} className="min-h-9">
                  {activity === 'submit' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  {activity === 'submit' ? 'Submitting…' : 'Submit'}
                </Button>
              </div>
            </div>
            <CodeEditor
              key={editorDoc.revision}
              initialValue={editorDoc.code}
              onChange={(value) => (code.current = value)}
            />
          </section>

          <section aria-label="Results" aria-live="polite" className="space-y-4">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Results</h2>
            {runError ? (
              <p role="alert" className={`${ALERT} border-l-danger`}>
                {runError}
              </p>
            ) : view?.kind === 'run' ? (
              <RunResults problem={problem} judgement={view.judgement} />
            ) : view?.kind === 'submission' ? (
              <>
                {view.fromHistory && (
                  <p className="font-sans text-sm text-fg-mute">Showing a past submission. Its code is in the editor.</p>
                )}
                <SubmissionResult problem={problem} submission={view.submission} />
                {!view.stored && (
                  <p role="alert" className={`${ALERT} border-l-warn`}>
                    This result could not be saved to your submissions. Submit again to record it.
                  </p>
                )}
              </>
            ) : (
              <p className="font-sans text-sm text-fg-mute">{activity ? ACTIVITY_HINT[activity] : IDLE_HINT}</p>
            )}
          </section>

          <SubmissionHistory
            submissions={history.data}
            isLoading={history.isLoading}
            isError={history.isError}
            onRetry={() => history.refetch()}
            openId={openId}
            disabled={busy}
            onOpen={openSubmission}
            openError={openError}
          />
        </div>
      </div>
    </div>
  );
}
