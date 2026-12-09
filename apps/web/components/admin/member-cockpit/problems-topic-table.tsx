'use client';
import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { clsx } from 'clsx';
import { ChevronRight } from 'lucide-react';
import { TOPIC_READINGS, VERDICT_LABELS } from '@ics-select/shared';
import {
  CODE_DISPLAY_MAX_LENGTH,
  ITEM_OUTCOME_LABEL,
  READING_LABEL,
  RESULT_LABEL,
  TONE_TEXT,
  displayCode,
  formatDuration,
  formatHours,
  secondsToMinutes,
  topicsNeedingAttention,
  type OutcomeTone,
} from '../../../lib/admin/member-problems';
import {
  useAdminSubmissionCode,
  type MemberProblemsResponse,
  type MemberProblemsTopic,
  type MemberProblemsTopicProblem,
} from '../../../lib/queries/admin-member-problems';

const CodeViewer = dynamic(() => import('../../problems/code-viewer'), {
  ssr: false,
  loading: () => <p className="px-5 py-4 font-sans text-xs text-fg-mute">Loading…</p>,
});

const COLUMNS = 9;
const TH = 'px-5 py-2.5 font-sans text-xs font-medium text-fg-mute whitespace-nowrap border-y border-border-token';
const TD = 'px-5 py-3 font-sans text-sm text-fg border-b border-border-token';
/** The topic column stays in place while the table scrolls sideways. */
const STICKY = 'sticky left-0 z-10 border-r border-border-token';
const EARLIER_TIME = 'Includes time from before this cycle';
const NUM = 'text-right tabular-nums whitespace-nowrap';
const DASH = '—';

/** An outlined pill in an outcome colour, with an optional square dot. */
function TonePill({ tone, dot = false, children }: { tone: OutcomeTone; dot?: boolean; children: ReactNode }) {
  return (
    <span
      className={clsx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-pill border border-current px-2.5 py-0.5 font-sans text-xs font-semibold',
        TONE_TEXT[tone],
      )}
    >
      {dot && <span aria-hidden="true" className="h-2 w-2 rounded-sm bg-current" />}
      {children}
    </span>
  );
}

const dateTime = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  );

/** The time shown for a problem: up to the first accepted submission when solved, else all of it. */
function problemTime(p: MemberProblemsTopicProblem): string {
  const solved = p.result === 'FIRST_TRY' || p.result === 'SOLVED' || p.result === 'AFTER_SOLUTION';
  const seconds = solved ? p.activeSecondsAtFirstSolve : p.activeSeconds;
  return seconds === null || seconds === 0 ? DASH : formatDuration(seconds);
}

function SubmissionCode({ problem }: { problem: MemberProblemsTopicProblem }) {
  const code = problem.code!;
  const { data, isLoading, isError, refetch } = useAdminSubmissionCode(problem.slug, code.submissionId);
  const shown = data ? displayCode(data.code) : null;
  return (
    <section
      aria-label={`Code of ${problem.title}`}
      data-testid="submission-code"
      className="mt-4 overflow-hidden rounded-card border border-border-token bg-surface"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
        <p className="font-sans text-xs font-medium text-fg-soft">
          {problem.title} · submission <span className="tabular-nums">#{code.ordinal}</span>
        </p>
        <p className="font-sans text-xs text-fg-mute">
          <span className={clsx('font-semibold', code.verdict === 'ACCEPTED' ? 'text-outcome-done-easy' : 'text-outcome-stuck')}>
            {VERDICT_LABELS[code.verdict]}
          </span>
          {' · '}
          <time dateTime={code.createdAt} className="tabular-nums">{dateTime(code.createdAt)}</time>
        </p>
      </div>
      <div className="border-t border-border-token">
        {isLoading && <p role="status" className="px-5 py-4 font-sans text-xs text-fg-mute">Loading…</p>}
        {isError && (
          <p role="alert" className="px-5 py-4 font-sans text-xs text-fg-mute">
            Could not load the code.{' '}
            <button type="button" onClick={() => void refetch()} className="underline hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              Try again
            </button>
          </p>
        )}
        {shown && <CodeViewer code={shown.text} ariaLabel={`Code of ${problem.title}, submission ${code.ordinal}`} />}
        {shown?.truncated && (
          <p className="border-t border-border-token px-5 py-2.5 font-sans text-xs text-fg-mute">
            Showing the first {CODE_DISPLAY_MAX_LENGTH.toLocaleString('en-US')} characters.
          </p>
        )}
      </div>
    </section>
  );
}

/** Marks a time that includes time from before the cycle. */
function EarlierMark() {
  return (
    <abbr title={EARLIER_TIME} className="ml-0.5 text-fg-mute no-underline">
      *
    </abbr>
  );
}

function TopicDetail({ topic }: { topic: MemberProblemsTopic }) {
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const open = topic.problems.find((p) => p.slug === openSlug && p.code) ?? null;
  const inner = 'px-4 py-2 font-sans text-[13px] text-fg';

  return (
    <div data-testid="topic-detail">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr]">
        <section aria-label="Self-study" className="min-w-0 overflow-hidden rounded-card border border-border-token bg-surface">
          <div className="flex items-center justify-between gap-2 px-5 py-3">
            <p className="font-sans text-xs font-medium text-fg-soft">Self-study</p>
            <p className="font-sans text-xs tabular-nums text-fg-mute">
              {formatHours(topic.selfStudyMinutes)} of {formatHours(topic.plannedMinutes)}
            </p>
          </div>
          {topic.items.length === 0 ? (
            <p className="border-t border-border-token px-5 py-3 font-sans text-xs text-fg-mute">No self-study items in this topic.</p>
          ) : (
            <div className="overflow-x-auto border-t border-border-token">
              <table className="w-full border-collapse">
                <tbody className="divide-y divide-border-token">
                  {topic.items.map((item) => {
                    const outcome = ITEM_OUTCOME_LABEL[item.outcome];
                    return (
                      <tr key={item.planItemId}>
                        <td className={inner}>{item.title}</td>
                        <td className={clsx(inner, NUM, item.outcome === 'SKIPPED' && 'text-fg-mute')}>{item.minutes} min</td>
                        <td className={clsx(inner, 'text-right')}><TonePill tone={outcome.tone}>{outcome.label}</TonePill></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <p className="border-t border-border-token px-5 py-2.5 font-sans text-xs text-fg-mute">
            Plan items that are themselves a problem are on the problems side.
          </p>
        </section>

        <section aria-label="Problems" className="min-w-0 overflow-hidden rounded-card border border-border-token bg-surface">
          <div className="flex items-center justify-between gap-2 px-5 py-3">
            <p className="font-sans text-xs font-medium text-fg-soft">Problems</p>
            <p className="font-sans text-xs tabular-nums text-fg-mute">
              {topic.solved} solved of {topic.attempted} · {formatHours(secondsToMinutes(topic.problemSeconds))}
            </p>
          </div>
          {topic.problems.length === 0 ? (
            <p className="border-t border-border-token px-5 py-3 font-sans text-xs text-fg-mute">No problem of this topic in this range.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="text-left">
                    <th scope="col" className={clsx(TH, '!px-4')}>Problem</th>
                    <th scope="col" className={clsx(TH, '!px-4 text-right')}>Submissions</th>
                    <th
                      scope="col"
                      className={clsx(TH, '!px-4 text-right')}
                      title="Active time up to the first accepted submission; all the active time while not solved"
                    >
                      Time
                    </th>
                    <th scope="col" className={clsx(TH, '!px-4')}>Result</th>
                    <th scope="col" aria-label="Code" className={clsx(TH, '!px-4')} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-token">
                  {topic.problems.map((p) => {
                    const result = RESULT_LABEL[p.result];
                    return (
                      <tr key={p.slug} data-testid="topic-problem-row">
                        <td className={inner}>{p.title}</td>
                        <td className={clsx(inner, NUM)}>{p.submissions}</td>
                        <td className={clsx(inner, NUM)}>
                          {problemTime(p)}
                          {p.includesEarlierTime && <EarlierMark />}
                        </td>
                        <td className={inner}><TonePill tone={result.tone}>{result.label}</TonePill></td>
                        <td className={clsx(inner, 'text-right')}>
                          {p.code && (
                            <button
                              type="button"
                              aria-expanded={openSlug === p.slug}
                              onClick={() => setOpenSlug(openSlug === p.slug ? null : p.slug)}
                              className="whitespace-nowrap font-sans text-[13px] text-primary underline hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              {openSlug === p.slug ? 'Hide code' : 'View code'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {topic.includesEarlierTime && (
            <p data-testid="earlier-time-note" className="border-t border-border-token px-5 py-2.5 font-sans text-xs text-fg-mute">
              * {EARLIER_TIME.toLowerCase()}
            </p>
          )}
        </section>
      </div>
      {open && <SubmissionCode key={open.code!.submissionId} problem={open} />}
    </div>
  );
}

/**
 * Scrolls its content sideways when it does not fit, and publishes its own
 * width as `--visible-width`, so a row inside can keep to what is on screen.
 */
function SidewaysScroller({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const publish = () => el.style.setProperty('--visible-width', `${el.clientWidth}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className="overflow-x-auto">{children}</div>;
}

export function ProblemsTopicTable({ data }: { data: MemberProblemsResponse }) {
  const { topics, studiedTopicsWithoutProblems: withoutProblems, problemsWithoutTopic: withoutTopic } = data;
  // A reading uses the whole cycle: the 7-day range has none.
  const readings = data.range !== '7d';
  const [openTopic, setOpenTopic] = useState<string | null>(null);
  const attention = topicsNeedingAttention(topics);

  return (
    <section data-testid="problems-topics" className="bg-surface border border-border-token rounded-card overflow-hidden">
      <div className="px-5 pt-5 pb-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-sans text-xs text-fg-mute font-medium">Self-study × problems</p>
          <p className="font-sans text-xs text-fg-mute">by topic · time on problems counts as study hours</p>
        </div>
        <p className="font-sans text-base text-fg mt-0.5">
          {readings && (
            <>
              <span className="font-semibold tabular-nums text-xl">{attention}</span>
              <span className="text-fg-mute text-sm"> of </span>
            </>
          )}
          <span className="font-semibold tabular-nums text-xl">{topics.length}</span>
          <span className={clsx('text-sm', readings && attention > 0 ? 'text-outcome-stuck font-medium' : 'text-fg-mute')}>
            {' '}{topics.length === 1 ? 'topic' : 'topics'}
            {readings ? ` ${attention === 1 ? 'needs' : 'need'} attention` : ' in the last 7 days'}
          </span>
        </p>
      </div>

      {topics.length > 0 && (
        <SidewaysScroller>
          <table className="w-full min-w-[980px] border-separate border-spacing-0">
            <thead>
              <tr className="text-left">
                <th scope="col" className={clsx(TH, STICKY, 'bg-surface')}>Topic</th>
                <th scope="col" className={TH}>Reading</th>
                <th
                  scope="col"
                  className={clsx(TH, 'text-right')}
                  title="Completed self-study: minutes of the plan items with a positive outcome. The Topic engagement card also counts stuck items."
                >
                  Completed self-study
                </th>
                <th
                  scope="col"
                  className={clsx(TH, 'text-right')}
                  title={
                    readings
                      ? 'Active time on the problems of the topic'
                      : 'Time on problems touched in the last 7 days: a problem counts whole when it was last worked on in the window'
                  }
                >
                  Problems
                </th>
                <th scope="col" className={clsx(TH, 'text-right')}>Total hours</th>
                <th scope="col" className={clsx(TH, 'text-right')}>Solved</th>
                <th scope="col" className={clsx(TH, 'text-right')} title="Solved problems accepted at the first submission">First try</th>
                <th scope="col" className={clsx(TH, 'text-right')} title="Median active time up to the first accepted submission">Median time</th>
                <th scope="col" className={clsx(TH, 'text-right')}>Saw solution first</th>
              </tr>
            </thead>
            <tbody>
              {topics.map((t) => {
                const isOpen = openTopic === t.topicId;
                const reading = t.reading ? READING_LABEL[t.reading] : null;
                const none = t.attempted === 0;
                return (
                  <Fragment key={t.topicId}>
                    <tr data-testid="problems-topic-row" className={clsx(isOpen && 'bg-surface-hover')}>
                      <th scope="row" className={clsx(TD, STICKY, 'text-left font-semibold', isOpen ? 'bg-surface-hover' : 'bg-surface')}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenTopic(isOpen ? null : t.topicId)}
                          className="inline-flex items-center gap-1.5 rounded-input text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        >
                          <ChevronRight
                            aria-hidden="true"
                            className={clsx('h-3.5 w-3.5 shrink-0 text-fg-mute transition-transform', isOpen && 'rotate-90')}
                            strokeWidth={1.5}
                          />
                          {t.label}
                        </button>
                      </th>
                      <td className={TD}>
                        {reading ? <TonePill tone={reading.tone} dot>{reading.label}</TonePill> : <span className="text-fg-mute">{DASH}</span>}
                      </td>
                      <td className={clsx(TD, NUM)}>{formatHours(t.selfStudyMinutes)}</td>
                      <td className={clsx(TD, NUM)}>
                        {formatHours(secondsToMinutes(t.problemSeconds))}
                        {t.includesEarlierTime && <EarlierMark />}
                      </td>
                      <td className={clsx(TD, NUM, 'font-semibold')}>
                        {formatHours(t.selfStudyMinutes + secondsToMinutes(t.problemSeconds))}
                      </td>
                      <td className={clsx(TD, NUM)}>{t.solved} of {t.attempted}</td>
                      <td className={clsx(TD, NUM)}>{t.firstTryPct === null ? DASH : `${t.firstTryPct}%`}</td>
                      <td
                        className={clsx(TD, NUM)}
                        title={t.unmeasured > 0 ? `${t.unmeasured} solved without a measured time` : undefined}
                      >
                        {t.medianSolveSeconds === null ? DASH : formatDuration(t.medianSolveSeconds)}
                      </td>
                      <td className={clsx(TD, NUM)}>{none ? DASH : t.sawSolutionFirst}</td>
                    </tr>
                    {isOpen && (
                      <tr>
                        <td colSpan={COLUMNS} className="border-b border-border-token bg-bg-subtle p-0">
                          <div className="sticky left-0 w-[var(--visible-width,100%)] p-5">
                            <TopicDetail topic={t} />
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </SidewaysScroller>
      )}

      {withoutProblems > 0 && (
        <p data-testid="topics-without-problems" className="px-5 py-3 font-sans text-xs text-fg-mute">
          {withoutProblems} studied {withoutProblems === 1 ? 'topic has' : 'topics have'} no problems here yet.
        </p>
      )}

      {withoutTopic > 0 && (
        <p data-testid="problems-without-topic" className="px-5 py-3 font-sans text-xs text-fg-mute">
          {withoutTopic} {withoutTopic === 1 ? 'problem has' : 'problems have'} no topic.
        </p>
      )}

      {!readings && (
        <p data-testid="readings-note" className="border-t border-border-token px-5 py-3 font-sans text-xs text-fg-mute">
          Readings use the whole cycle
        </p>
      )}

      {readings && (
      <details open className="border-t border-border-token">
        <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3 font-sans text-xs font-medium text-fg-mute hover:bg-bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden="true" className="h-3 w-3 transition-transform [details[open]_&]:rotate-90" strokeWidth={1.5} />
          How to read
        </summary>
        <dl className="divide-y divide-border-token border-t border-border-token">
          {TOPIC_READINGS.map((code) => (
            <div key={code} className="flex flex-col gap-1.5 px-5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
              <dt className="sm:w-52 sm:shrink-0"><TonePill tone={READING_LABEL[code].tone} dot>{READING_LABEL[code].label}</TonePill></dt>
              <dd className="font-sans text-[13px] text-fg-soft">{READING_LABEL[code].meaning}</dd>
            </div>
          ))}
        </dl>
      </details>
      )}

      <p className="border-t border-border-token px-5 py-3 font-sans text-xs text-fg-mute">
        Self-reported by the member&apos;s browser
      </p>
    </section>
  );
}
