'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Loader2, Monitor, Play, RotateCcw, Send, X } from 'lucide-react';
import {
  BATTERY_MISMATCH_CODE,
  SUBMISSION_CODE_MAX_LENGTH,
  buildSubmissionInput,
  describeFailedCase,
  findAborted,
  judge,
  judgeCase,
  toStorableText,
  type CaseExecution,
  type JsonValue,
  type Judgement,
  type RunPhase,
  type RunRequest,
  type SubmissionDetail,
  type SubmissionSummary,
} from '@ics-select/shared';
import {
  createSubmission,
  fetchProblemBattery,
  fetchSubmission,
  problemKeys,
  useProblemProgress,
  useSubmissions,
  type ProblemDto,
} from '../../lib/queries/problems';
import { ApiErrorResponse } from '../../lib/api/client';
import { useAuth } from '../../lib/auth/auth-context';
import { getCodeRunner } from '../../lib/problems/code-runner';
import { invalidatePlanQueries } from '../../lib/problems/plan-link';
import { solvedLabel } from '../../lib/problems/progress';
import { useProblemActivity } from '../../lib/problems/use-problem-activity';
import { useProblemDraft, type DraftStatus } from '../../lib/problems/use-problem-draft';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ui/confirm-dialog';
import { StudioPageHeader } from '../member/studio-page-header';
import type { EditorCursor } from './code-editor';
import { CustomCaseInput, type CustomCaseHandle } from './custom-case-input';
import { PlanItemOutcomeNote } from './plan-item-link';
import { ProblemSolution } from './problem-solution';
import { ProblemStatement } from './problem-statement';
import { ProblemTime } from './problem-time';
import { RunResults, type CustomCaseResult } from './run-results';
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
// Matches the `md:` breakpoint: from there up the page has the editor, Run and Submit.
const EDITOR_QUERY = '(min-width: 768px)';
const subscribeToEditor = (onChange: () => void) => {
  const query = window.matchMedia(EDITOR_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
const readHasEditor = () => window.matchMedia(EDITOR_QUERY).matches;
const NO_EDITOR = 'The run was stopped because the editor is not available on this screen size.';
// A problem's battery changes only when its content is seeded again.
const BATTERY_STALE_MS = 5 * 60_000;

type Activity = 'run' | 'submit' | 'open';
type Case = { args: JsonValue[]; expected: JsonValue };

/** What the Results section shows. */
type ResultView =
  | { kind: 'run'; judgement: Judgement; custom: CustomCaseResult | null }
  // `unsaved` says why a judged result was not saved; null when it was.
  | { kind: 'submission'; submission: SubmissionResultData; unsaved: string | null; fromHistory: boolean };

const UNSAVED_RETRY = 'This result could not be saved to your submissions. Submit again to record it.';
const UNSAVED_REJECTED =
  'This result could not be saved to your submissions: the server did not accept it. Submitting the same code again will not change that.';
const UNSAVED_STALE =
  'The test cases of this problem changed while your code ran, so this result was not saved. Submit again to run the current cases.';
const SIGNED_OUT = 'This result could not be saved because your session has ended. Sign in again, then submit it.';

/** Why a judged result was not saved, and whether submitting again can help. */
function unsavedReason(err: unknown): string {
  if (!(err instanceof ApiErrorResponse)) return UNSAVED_RETRY;
  if (err.apiError?.code === BATTERY_MISMATCH_CODE) return UNSAVED_STALE;
  if (err.status === 429) return `${err.message} This result was not saved.`;
  if (err.status === 401 || err.status === 403) return SIGNED_OUT;
  // A request timeout is temporary; any other 4xx is answered the same way every time.
  if (err.status >= 400 && err.status < 500 && err.status !== 408) return UNSAVED_REJECTED;
  return UNSAVED_RETRY;
}

const EMPTY_CODE = 'Write your solution before submitting.';
const CODE_TOO_LONG = `Your code is longer than the ${SUBMISSION_CODE_MAX_LENGTH.toLocaleString('en-US')} characters a submission can hold. Shorten it to submit.`;

/** Why this code cannot be stored as a submission, or null when it can. */
function unsubmittable(source: string): string | null {
  const text = toStorableText(source);
  if (text.trim() === '') return EMPTY_CODE;
  return text.length > SUBMISSION_CODE_MAX_LENGTH ? CODE_TOO_LONG : null;
}

const NO_RESULT = 'The run ended before your code produced a result. Try again.';
const CUSTOM_CASE_FAILED = 'The custom case could not be run.';
const RUN_BLOCKED = 'Nothing was run: the custom case has a value that cannot be used. Correct it or remove the case, then run again.';

const IDLE_HINT = 'Run your code against the examples, or submit it to check every case.';
// The interpreter is downloaded and started by the first run that needs it.
const LOADING_PYTHON = 'Loading Python…';
const LOADING_HINT = 'Loading Python… The first run downloads the Python runtime; the next ones start right away.';
const LOAD_FAILED_NAME = 'RunnerUnavailableError';
const ACTIVITY_HINT: Record<Activity, string> = {
  run: 'Running your code against the examples…',
  submit: 'Running your code against every case…',
  open: 'Opening the submission…',
};

// Shown beside the language; empty while the editor holds the starter code.
const DRAFT_LABEL: Record<DraftStatus, string> = {
  none: '',
  saved: 'Draft saved',
  'too-long': 'Draft not saved: code is too long',
  unsaved: 'Draft not saved: this browser could not store it',
};
const STALE_STARTER = 'The starter code for this problem has changed since this draft. Reset to see the new one.';

const ALERT = 'rounded-card border border-border-token border-l-[3px] bg-surface p-4 font-sans text-sm text-fg-soft';

/** Stands where the editor would be on a screen too narrow for it. */
function ComputerRequired() {
  return (
    <section
      aria-label="Editor"
      data-testid="computer-required"
      className="flex items-start gap-3 rounded-card border border-border-token bg-surface p-4"
    >
      <Monitor aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-fg-mute" strokeWidth={1.5} />
      <p className="font-sans text-sm text-fg-soft">Open this problem on a computer to write and run code.</p>
    </section>
  );
}

/** Stands where the editor would be while the signed-in member is not known: the draft in the editor is theirs. */
function MemberPending({ failed, onRetry }: { failed: boolean; onRetry: () => Promise<void> }) {
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    try {
      await onRetry();
    } finally {
      setRetrying(false);
    }
  };
  return (
    <section
      aria-label="Editor"
      data-testid="editor-pending"
      className="rounded-card border border-border-token bg-surface p-4 font-sans text-sm text-fg-mute"
    >
      {failed ? (
        <div role="alert">
          <p>Could not load your account.</p>
          <Button variant="ghost" size="sm" className="mt-4" disabled={retrying} onClick={retry}>
            Try again
          </Button>
        </div>
      ) : (
        <p role="status">Loading…</p>
      )}
    </section>
  );
}

export function ProblemWorkspace({ problem }: { problem: ProblemDto }) {
  const auth = useAuth();
  // The editor waits for the member; the statement, the hints and the history do not.
  const memberId = auth.user?.id ?? null;
  const queryClient = useQueryClient();
  // A phone-sized screen has no editor, Run or Submit: it reads the statement
  // and the past submissions, and never asks for the interpreter.
  const hasEditor = useSyncExternalStore(subscribeToEditor, readHasEditor, () => true);
  // The draft belongs to the editor of a known member: without either, nothing is read or stored.
  const draft = useProblemDraft({
    memberId,
    slug: problem.slug,
    language: problem.language,
    starterCode: problem.starterCode,
    enabled: hasEditor && memberId !== null,
    // A page that loaded without the editor had nowhere to type until now, so
    // the draft takes the place of the starter code.
    onLateRead: (restored) => {
      if (restored !== code.current) replaceCode(restored);
    },
  });
  const opensWith = draft.initialCode ?? problem.starterCode;
  const code = useRef(opensWith);
  // The editor reads its document once; a new revision remounts it with new code.
  const [editorDoc, setEditorDoc] = useState({ code: opensWith, revision: 0 });
  // Whether the editor holds something other than the starter code.
  const [modified, setModified] = useState(opensWith !== problem.starterCode);
  const [confirmReset, setConfirmReset] = useState(false);
  const editorSection = useRef<HTMLElement>(null);
  // Counts the times focus was sent to the editor.
  const [editorFocus, setEditorFocus] = useState(0);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [view, setView] = useState<ResultView | null>(null);
  // `retry` names the action to offer again when the interpreter could not be loaded.
  const [runError, setRunError] = useState<{ message: string; retry: 'run' | 'submit' | null } | null>(null);
  // Whether the run in flight is waiting for the interpreter or executing cases.
  const [phase, setPhase] = useState<RunPhase | null>(null);
  const customCase = useRef<CustomCaseHandle>(null);
  const [cursor, setCursor] = useState<EditorCursor | null>(null);
  const goToLine = (line: number) => setCursor((c) => ({ line, request: (c?.request ?? 0) + 1 }));
  const [openId, setOpenId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  // Why the last Submit did not start; cleared by the next action.
  const [submitBlocked, setSubmitBlocked] = useState<string | null>(null);
  // Whether the last Run did not start because of the custom case; cleared by the next action.
  const [runBlocked, setRunBlocked] = useState(false);
  // A past submission waiting for the member to confirm replacing the editor's code.
  const [pendingOpen, setPendingOpen] = useState<SubmissionSummary | null>(null);
  // Code that already exists in the history: the last one submitted or opened.
  const recorded = useRef<string | null>(null);
  const mounted = useRef(true);
  const history = useSubmissions(problem.slug);
  // Loading the page records the member's first open of the problem, where it can be attempted.
  const progress = useProblemProgress(problem.slug, hasEditor);
  // The member's active time on the problem is counted where it can be attempted, for a known member.
  const activeTime = useProblemActivity({ slug: problem.slug, enabled: hasEditor && memberId !== null });
  const busy = activity !== null;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // The past submission being read where there is no editor.
  const [reading, setReading] = useState<SubmissionDetail | null>(null);

  useEffect(() => {
    if (hasEditor) {
      // Warm up only where the two-column editor layout is shown; elsewhere the
      // interpreter loads on the first Run.
      if (window.matchMedia(EDITOR_LAYOUT_QUERY).matches) getCodeRunner().prepare?.();
    } else {
      // Keeps the code being written for when the editor is shown again.
      const written = code.current;
      if (written !== editorDoc.code) setEditorDoc({ code: written, revision: editorDoc.revision });
    }
    // Leaving the page, or a change between the two layouts, releases the interpreter.
    return () => getCodeRunner().dispose?.();
  }, [hasEditor]);

  /**
   * Calls the member's function in `source` once per entry of `cases`. Throws
   * when a case ended without a result of the member's code (the runner
   * stopped, or the value could not be read).
   */
  const runCases = async (
    source: string,
    cases: RunRequest['cases'],
    stopWhen?: RunRequest['stopWhen'],
  ): Promise<CaseExecution[]> => {
    // A run that was still preparing when the editor went away does not start.
    if (!readHasEditor()) throw new Error(NO_EDITOR);
    const executions = await getCodeRunner().run({
      code: source,
      language: problem.language,
      problem: {
        functionName: problem.functionName,
        params: problem.params,
        ...(problem.constraints && { constraints: problem.constraints }),
      },
      cases,
      ...(stopWhen && { stopWhen }),
      onPhase: setPhase,
    });
    const aborted = findAborted(executions);
    if (aborted) throw new Error(aborted.error ?? NO_RESULT);
    return executions;
  };

  /**
   * Executes `source` against `cases` in order, stopping at the first one that
   * does not pass. Throws when a case ended without a result of the member's
   * code: such a run has no verdict.
   */
  const execute = async (source: string, cases: Case[]): Promise<Judgement> => {
    const executions = await runCases(
      source,
      cases.map((c) => ({ args: c.args })),
      // Nothing runs past the first case that does not pass.
      (execution, index) => judgeCase(cases[index].expected, execution, problem.comparison) !== 'PASSED',
    );
    const judgement = judge(cases, executions, problem.comparison);
    // A failing case the runner never reported is not a result either.
    if (judgement.failedIndex !== null && judgement.failedIndex >= executions.length) throw new Error(NO_RESULT);
    return judgement;
  };

  const fail = (err: unknown, fallback: string, action: 'run' | 'submit') => {
    setView(null);
    const isError = err instanceof Error;
    setRunError({ message: isError ? err.message : fallback, retry: isError && err.name === LOAD_FAILED_NAME ? action : null });
  };

  const run = async () => {
    if (busy) return;
    // An invalid custom case is reported beside its fields, and nothing runs.
    const own = customCase.current?.read() ?? { kind: 'off' };
    setSubmitBlocked(null);
    setRunError(null);
    setRunBlocked(own.kind === 'invalid');
    if (own.kind === 'invalid') {
      // What the panel showed came from an earlier run, not from this one.
      setView(null);
      return;
    }
    setActivity('run');
    try {
      // Run judges the example cases only and stores nothing.
      const judgement = await execute(code.current, problem.examples);
      // The member's own case runs after the examples, whatever their result. It has no expected output.
      let custom: CustomCaseResult | null = null;
      if (own.kind === 'ready') {
        try {
          const [execution] = await runCases(code.current, [{ args: own.args }]);
          if (!execution) throw new Error(NO_RESULT);
          custom = { args: own.args, execution };
        } catch (err) {
          // The examples keep their results; the case reports why it has none.
          custom = { args: own.args, failure: err instanceof Error ? err.message : CUSTOM_CASE_FAILED };
        }
      }
      setView({ kind: 'run', judgement, custom });
    } catch (err) {
      fail(err, 'Could not run your code.', 'run');
    } finally {
      setActivity(null);
      setPhase(null);
    }
  };

  /** Runs `source` against the full battery and stores the result. */
  const judgeAndStore = async (source: string, retried: boolean): Promise<void> => {
    const batteryKey = problemKeys.battery(problem.slug);
    const { cases, hash } = await queryClient.fetchQuery({
      queryKey: batteryKey,
      queryFn: () => fetchProblemBattery(problem.slug),
      staleTime: BATTERY_STALE_MS,
    });
    const judgement = await execute(source, cases);
    // Nothing is stored for a page the member has already left.
    if (!mounted.current) return;
    const input = buildSubmissionInput(source, problem.language, judgement, hash);
    try {
      const stored = await createSubmission(problem.slug, input);
      queryClient.setQueryData(problemKeys.submission(problem.slug, stored.id), stored);
      recorded.current = source;
      setOpenId(stored.id);
      setView({ kind: 'submission', submission: stored, unsaved: null, fromHistory: false });
      await queryClient.invalidateQueries({ queryKey: problemKeys.submissions(problem.slug), exact: true });
      // The member's status on the problem list follows their submissions.
      void queryClient.invalidateQueries({ queryKey: problemKeys.list, exact: true });
      invalidatePlanQueries(queryClient, window.location.search);
      // The first accepted submission sets the first-solved time.
      if (stored.verdict === 'ACCEPTED' && !progress.data?.firstSolvedAt) {
        await queryClient.invalidateQueries({ queryKey: problemKeys.progress(problem.slug), exact: true });
      }
    } catch (err) {
      const apiError = err instanceof ApiErrorResponse ? err : null;
      if (!retried && apiError?.apiError?.code === BATTERY_MISMATCH_CODE) {
        // The problem's cases changed since they were loaded: load them again and run once more.
        queryClient.removeQueries({ queryKey: batteryKey, exact: true });
        return judgeAndStore(source, true);
      }
      // The verdict is still shown; only the record is missing.
      const failedCase = input.failedCase && describeFailedCase(input.failedCase, cases[input.failedCase.index]);
      setOpenId(null);
      setView({
        kind: 'submission',
        submission: { ...input, failedCase },
        unsaved: unsavedReason(err),
        fromHistory: false,
      });
    }
  };

  const submit = async () => {
    if (busy) return;
    // Code that cannot be stored is not run: its result would have nowhere to go.
    const blocked = unsubmittable(code.current);
    setSubmitBlocked(blocked);
    setRunBlocked(false);
    if (blocked) return;
    setActivity('submit');
    setRunError(null);
    setOpenError(null);
    try {
      // The time counted so far reaches the API before a result that may be the first accepted one.
      await activeTime.flush();
      await judgeAndStore(code.current, false);
    } catch (err) {
      fail(err, 'Could not submit your code.', 'submit');
    } finally {
      setActivity(null);
      setPhase(null);
    }
  };

  const fetchStored = (id: string) =>
    queryClient.fetchQuery({
      queryKey: problemKeys.submission(problem.slug, id),
      queryFn: () => fetchSubmission(problem.slug, id),
      // A stored submission never changes.
      staleTime: Infinity,
    });

  /** Where there is no editor, a past submission is opened to be read: nothing is loaded anywhere. */
  const readSubmission = async (summary: SubmissionSummary) => {
    if (busy) return;
    setActivity('open');
    setOpenError(null);
    try {
      setReading(await fetchStored(summary.id));
    } catch {
      setOpenError('Could not open this submission.');
    } finally {
      setActivity(null);
    }
  };

  /** Puts `next` in the editor in place of what is there. */
  const replaceCode = (next: string) => {
    code.current = next;
    setModified(next !== problem.starterCode);
    setEditorDoc((d) => ({ code: next, revision: d.revision + 1 }));
  };

  const resetCode = () => {
    setConfirmReset(false);
    replaceCode(problem.starterCode);
    draft.reset();
    // The editor no longer holds a submission's code.
    setOpenId(null);
    setView((v) => (v?.kind === 'submission' && v.fromHistory ? null : v));
    setEditorFocus((n) => n + 1);
  };

  // Runs after the new editor has mounted. The confirmation closes with a
  // transition and holds focus until it is gone, so the editor is focused after it.
  useEffect(() => {
    if (editorFocus === 0) return;
    const deadline = performance.now() + 1000;
    let settled = false;
    let frame = requestAnimationFrame(function focusWhenClosed() {
      const open = document.querySelector('[role="dialog"]') !== null;
      if (open && performance.now() < deadline) {
        frame = requestAnimationFrame(focusWhenClosed);
      } else if (!settled) {
        // One more frame: the dialog hands focus back as it leaves.
        settled = true;
        frame = requestAnimationFrame(focusWhenClosed);
      } else {
        editorSection.current?.querySelector<HTMLElement>('.cm-content')?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [editorFocus]);

  /** Loads a past submission: its code goes to the editor, its result to the panel. */
  const loadSubmission = async (summary: SubmissionSummary) => {
    if (busy) return;
    setActivity('open');
    setSubmitBlocked(null);
    setRunBlocked(false);
    setOpenError(null);
    try {
      const submission = await fetchStored(summary.id);
      recorded.current = submission.code;
      // The opened code is the draft from now on.
      replaceCode(submission.code);
      draft.replace(submission.code);
      setOpenId(submission.id);
      setRunError(null);
      setView({ kind: 'submission', submission, unsaved: null, fromHistory: true });
    } catch {
      setOpenError('Could not open this submission.');
    } finally {
      setActivity(null);
    }
  };

  /** Opening a submission replaces the editor's code; code that exists nowhere else is confirmed first. */
  const openSubmission = (summary: SubmissionSummary) => {
    if (busy) return;
    const unrecorded = code.current !== problem.starterCode && code.current !== recorded.current;
    if (unrecorded) setPendingOpen(summary);
    else void loadSubmission(summary);
  };

  return (
    <div className="space-y-8">
      <ConfirmDialog
        isOpen={pendingOpen !== null}
        onClose={() => setPendingOpen(null)}
        onConfirm={() => {
          const summary = pendingOpen;
          setPendingOpen(null);
          if (summary) void loadSubmission(summary);
        }}
        title="Replace the code in the editor?"
        description="The code you are writing has not been submitted. Opening this submission replaces it."
        confirmLabel="Replace code"
        cancelLabel="Keep editing"
        confirmColor="primary"
      />
      <ConfirmDialog
        isOpen={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetCode}
        title="Reset to the starter code?"
        description="The code in the editor is replaced by the starter code, and your saved draft is removed. Your submissions are kept."
        confirmLabel="Reset code"
        cancelLabel="Keep editing"
        confirmColor="danger"
      />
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
        <div className="min-w-0 space-y-8">
          <ProblemStatement problem={problem} />
          {/* A Submit in flight may solve the problem, so the section waits for its result. */}
          {/* The solution is offered where the problem can be attempted. */}
          {hasEditor && (
            <ProblemSolution slug={problem.slug} progress={progress.data} disabled={activity === 'submit'} />
          )}
        </div>

        {!hasEditor ? (
          <div className="min-w-0 space-y-6">
            <ComputerRequired />
            {reading && (
              <section aria-label="Results" aria-live="polite" className="space-y-4">
                <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Submission</h2>
                <SubmissionResult problem={problem} submission={reading} />
                <pre
                  data-testid="submission-code"
                  className="overflow-x-auto rounded-card border border-border-token bg-surface p-4 font-mono text-[13px] leading-relaxed text-fg"
                >
                  {reading.code}
                </pre>
              </section>
            )}
            <SubmissionHistory
              submissions={history.data}
              isLoading={history.isLoading}
              isError={history.isError}
              onRetry={() => history.refetch()}
              openId={reading?.id ?? null}
              disabled={busy}
              onOpen={readSubmission}
              openError={openError}
            />
          </div>
        ) : (
        <div className="min-w-0 space-y-6">
          {memberId === null ? (
            <MemberPending failed={auth.isError} onRetry={auth.refetch} />
          ) : (
          <>
          <section ref={editorSection} aria-label="Editor" className="overflow-hidden rounded-card border border-border-token bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-border-token px-4 py-2">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
                <span className="font-mono text-[11px] uppercase tracking-label text-fg-mute">
                  {LANGUAGE_LABEL[problem.language]}
                </span>
                {/* Always present, so a change of its text is announced; it changes when a save ends differently. */}
                <span role="status" data-testid="draft-status" className="font-sans text-xs text-fg-mute">
                  {DRAFT_LABEL[draft.status]}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmReset(true)}
                  disabled={busy || !modified}
                  className="min-h-9"
                >
                  <RotateCcw aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                  Reset
                </Button>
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
                  {activity !== 'run' ? 'Run' : phase === 'loading' ? LOADING_PYTHON : 'Running…'}
                </Button>
                <Button size="sm" onClick={submit} disabled={busy} aria-busy={activity === 'submit'} className="min-h-9">
                  {activity === 'submit' ? (
                    <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Send aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  {activity !== 'submit' ? 'Submit' : phase === 'loading' ? LOADING_PYTHON : 'Submitting…'}
                </Button>
              </div>
            </div>
            {draft.staleStarter && (
              <div
                data-testid="stale-starter"
                className="flex items-center justify-between gap-3 border-b border-border-token bg-bg-subtle px-4 py-2 font-sans text-sm text-fg-soft"
              >
                <p>{STALE_STARTER}</p>
                <button
                  type="button"
                  aria-label="Dismiss"
                  onClick={() => draft.dismissStale(code.current)}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-input text-fg-mute hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            )}
            <CodeEditor
              key={editorDoc.revision}
              initialValue={editorDoc.code}
              cursor={cursor}
              onChange={(value) => {
                code.current = value;
                setModified(value !== problem.starterCode);
                draft.edit(value);
              }}
            />
          </section>

          <CustomCaseInput
            key={memberId}
            ref={customCase}
            scope={{ memberId, slug: problem.slug, language: problem.language }}
            params={problem.params}
            example={problem.examples[0]?.args}
          />

          <section aria-label="Results" aria-live="polite" className="space-y-4">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Results</h2>
            {submitBlocked && (
              <p role="alert" data-testid="submit-blocked" className={`${ALERT} border-l-warn`}>
                {submitBlocked}
              </p>
            )}
            {runBlocked && (
              <p role="alert" data-testid="run-blocked" className={`${ALERT} border-l-warn`}>
                {RUN_BLOCKED}
              </p>
            )}
            {runError ? (
              <div role="alert" data-testid="run-error" className={`${ALERT} border-l-danger`}>
                <p>{runError.message}</p>
                {runError.retry && (
                  <>
                    <p className="mt-2">Nothing was run. Check your connection and try again.</p>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mt-4"
                      disabled={busy}
                      onClick={runError.retry === 'submit' ? submit : run}
                    >
                      Try again
                    </Button>
                  </>
                )}
              </div>
            ) : view?.kind === 'run' ? (
              <RunResults problem={problem} judgement={view.judgement} custom={view.custom} onGoToLine={goToLine} />
            ) : view?.kind === 'submission' ? (
              <>
                {view.fromHistory && (
                  <p className="font-sans text-sm text-fg-mute">Showing a past submission. Its code is in the editor.</p>
                )}
                <SubmissionResult problem={problem} submission={view.submission} />
                {view.submission.verdict === 'ACCEPTED' && !view.fromHistory && !view.unsaved && <PlanItemOutcomeNote />}
                {view.unsaved && (
                  <p role="alert" className={`${ALERT} border-l-warn`}>
                    {view.unsaved}
                  </p>
                )}
              </>
            ) : runBlocked ? null : (
              <p className="font-sans text-sm text-fg-mute">
                {!activity ? IDLE_HINT : phase === 'loading' ? LOADING_HINT : ACTIVITY_HINT[activity]}
              </p>
            )}
          </section>
          </>
          )}

          <SubmissionHistory
            submissions={history.data}
            isLoading={history.isLoading}
            isError={history.isError}
            onRetry={() => history.refetch()}
            openId={openId}
            // Opening a submission puts its code in the editor, which waits for the member.
            disabled={busy || memberId === null}
            onOpen={openSubmission}
            openError={openError}
            solved={solvedLabel(progress.data)}
          />
          <ProblemTime seconds={problem.activeSeconds ?? 0} />
        </div>
        )}
      </div>
    </div>
  );
}
