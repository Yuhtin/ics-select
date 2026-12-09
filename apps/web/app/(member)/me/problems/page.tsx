'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { clsx } from 'clsx';
import { CircleCheck, Circle, CircleDot, ExternalLink, type LucideIcon } from 'lucide-react';
import {
  useComingSoonProblems,
  useProblems,
  type ComingSoonProblemDto,
  type ProblemListItemDto,
  type ProblemStatus,
} from '../../../../lib/queries/problems';
import {
  DIFFICULTIES,
  STATUSES,
  inScope,
  isAvailable,
  knownFilters,
  listEntries,
  readProblemFilters,
  topicsOf,
  visibleProblems,
  writeProblemFilters,
  type ProblemFilters,
} from '../../../../lib/problems/list';
import { Button } from '../../../../components/ui/button';
import { StudioPageHeader } from '../../../../components/member/studio-page-header';

const DIFFICULTY_LABEL = { EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard' } as const;
const STATUS: Record<ProblemStatus, { label: string; icon: LucideIcon; tone: string }> = {
  SOLVED: { label: 'Solved', icon: CircleCheck, tone: 'text-success' },
  ATTEMPTED: { label: 'Attempted', icon: CircleDot, tone: 'text-warn' },
  NOT_STARTED: { label: 'Not started', icon: Circle, tone: 'text-fg-faint' },
};

const NOTE = 'border-b border-border-token py-8 font-sans text-sm text-fg-mute';
const FOCUS = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
const DIFFICULTY = 'shrink-0 font-mono text-[11px] uppercase tracking-label text-fg-mute';
// Width of the last column from `sm` up, the same in both kinds of row, so the difficulty lines up.
const TRAILING = 'sm:w-36';
const GROUP_LABEL = 'font-sans text-xs font-semibold uppercase tracking-label text-fg-mute';

function Chip({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      className={clsx(
        'inline-flex min-h-9 items-center rounded-pill border px-3 font-sans text-xs transition-colors duration-150',
        FOCUS,
        on ? 'border-fg bg-fg text-bg' : 'border-border-token bg-surface text-fg-soft hover:bg-surface-hover',
      )}
    >
      {label}
    </button>
  );
}

/** One filter with a few fixed values: "All" plus a chip per value. */
function ChipFilter<T extends string>({
  name,
  values,
  labelOf,
  value,
  onChange,
}: {
  name: string;
  values: readonly T[];
  labelOf: (value: T) => string;
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <div role="group" aria-label={name} className="flex flex-wrap items-center gap-1.5">
      <span aria-hidden="true" className={clsx(GROUP_LABEL, 'mr-1.5')}>
        {name}
      </span>
      <Chip on={value === null} onPress={() => onChange(null)} label="All" />
      {values.map((v) => (
        <Chip key={v} on={value === v} onPress={() => onChange(v)} label={labelOf(v)} />
      ))}
    </div>
  );
}

function ProblemRow({ problem }: { problem: ProblemListItemDto }) {
  const status = STATUS[problem.status];
  const Icon = status.icon;
  return (
    <li data-testid="problem-row" data-status={problem.status}>
      <Link
        href={`/me/problems/${problem.slug}`}
        className={clsx(
          'flex min-h-16 items-center gap-4 border-b border-border-token px-2 py-3 transition-colors duration-150 hover:bg-surface-hover',
          FOCUS,
        )}
      >
        <Icon aria-hidden="true" className={clsx('h-5 w-5 shrink-0', status.tone)} strokeWidth={1.5} />
        <span className="min-w-0 flex-1">
          <span data-testid="problem-title" className="block font-sans text-[15px] font-medium text-fg">
            {problem.title}
          </span>
          {problem.topics.length > 0 && (
            <span className="mt-1 block font-sans text-xs text-fg-mute">
              {problem.topics.map((t) => t.label).join(' · ')}
            </span>
          )}
        </span>
        {problem.difficulty && (
          <span data-testid="problem-difficulty" className={DIFFICULTY}>
            {DIFFICULTY_LABEL[problem.difficulty]}
          </span>
        )}
        <span className={clsx('sr-only shrink-0 font-sans text-xs text-fg-soft sm:not-sr-only sm:text-right', TRAILING)}>
          {status.label}
        </span>
      </Link>
    </li>
  );
}

/** A problem that is not on the platform yet: no status and no page of its own, only the way out to LeetCode. */
function ComingSoonRow({ problem }: { problem: ComingSoonProblemDto }) {
  return (
    <li
      data-testid="coming-soon-row"
      className="flex min-h-16 items-center gap-4 border-b border-border-token px-2 py-3"
    >
      {/* Keeps the title in line with the rows that have a status icon. */}
      <span aria-hidden="true" className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1">
        <span data-testid="problem-title" className="block font-sans text-[15px] text-fg-mute">
          {problem.title}
        </span>
        <span className="mt-1 block font-sans text-xs text-fg-mute">
          {[
            'Coming soon',
            ...(problem.number === null ? [] : [`LeetCode ${problem.number}`]),
            ...problem.topics.map((t) => t.label),
          ].join(' · ')}
        </span>
      </span>
      {problem.difficulty && (
        <span data-testid="problem-difficulty" className={DIFFICULTY}>
          {DIFFICULTY_LABEL[problem.difficulty]}
        </span>
      )}
      <a
        href={problem.url}
        target="_blank"
        rel="noopener noreferrer"
        className={clsx(
          'inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center gap-1.5 rounded-input font-sans text-xs text-fg-soft transition-colors duration-150 hover:text-fg sm:justify-end',
          TRAILING,
          FOCUS,
        )}
      >
        <span className="sr-only sm:not-sr-only">Open on LeetCode</span>
        <ExternalLink aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={1.5} />
      </a>
    </li>
  );
}

function ProblemList() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data, isLoading, error, refetch, isFetching } = useProblems();
  // The filters live in the query string, so a reload or a shared link keeps them.
  const requested = readProblemFilters(searchParams);
  // Asked for only while the list shows them.
  const comingSoon = useComingSoonProblems(!requested.availableOnly);

  if (isLoading || (!requested.availableOnly && comingSoon.isLoading)) return <p role="status" className={NOTE}>Loading…</p>;
  if (error || !data) {
    return (
      <div role="alert" className={NOTE}>
        <p>Could not load the problems.</p>
        <Button variant="ghost" size="sm" className="mt-4" disabled={isFetching} onClick={() => refetch()}>
          Try again
        </Button>
      </div>
    );
  }

  const entries = listEntries(data, comingSoon.data);
  const filters = knownFilters(requested, entries);
  const setFilters = (next: Partial<ProblemFilters>) => {
    // Read from the address itself: two changes in a row both count. What the
    // address names and the list does not have is left out before the change,
    // and a topic the changed set of rows does not cover is left out after it.
    const current = knownFilters(readProblemFilters(new URLSearchParams(window.location.search)), entries);
    const query = writeProblemFilters(knownFilters({ ...current, ...next }, entries));
    // The App Router keeps useSearchParams in step with the History API.
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const availability = (
    <div>
      <Chip
        on={filters.availableOnly}
        onPress={() => setFilters({ availableOnly: !filters.availableOnly })}
        label="Available here"
      />
    </div>
  );
  const comingSoonFailed = !filters.availableOnly && comingSoon.isError && (
    <div role="alert" className="font-sans text-sm text-fg-mute">
      <p>Could not load the coming soon problems.</p>
      <Button variant="ghost" size="sm" className="mt-2" disabled={comingSoon.isFetching} onClick={() => comingSoon.refetch()}>
        Try again
      </Button>
    </div>
  );
  const listed = inScope(entries, filters);
  if (listed.length === 0) {
    return (
      <>
        <p className={NOTE}>No problems yet.</p>
        {availability}
        {comingSoonFailed}
      </>
    );
  }

  const topics = topicsOf(listed);
  const shown = visibleProblems(entries, filters);
  // The summary counts only what can be solved here.
  const solved = data.filter((p) => p.status === 'SOLVED').length;
  const filtered = filters.topic !== null || filters.difficulty !== null || filters.status !== null;

  return (
    <>
      <p className="font-sans text-sm text-fg-soft" data-testid="problems-summary">
        {solved} of {data.length} solved
      </p>

      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-8">
        {topics.length > 0 && (
          <label className="flex items-center gap-3">
            <span className={GROUP_LABEL}>Topic</span>
            <select
              value={filters.topic ?? ''}
              onChange={(e) => setFilters({ topic: e.target.value || null })}
              className={clsx(
                'min-h-9 rounded-input border border-border-token bg-surface px-3 font-sans text-xs text-fg',
                FOCUS,
              )}
            >
              <option value="">All topics</option>
              {topics.map((t) => (
                <option key={t.slug} value={t.slug}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <ChipFilter
          name="Difficulty"
          values={DIFFICULTIES}
          labelOf={(d) => DIFFICULTY_LABEL[d]}
          value={filters.difficulty}
          onChange={(difficulty) => setFilters({ difficulty })}
        />
        <ChipFilter
          name="Status"
          values={STATUSES}
          labelOf={(s) => STATUS[s].label}
          value={filters.status}
          onChange={(status) => setFilters({ status })}
        />
        {availability}
      </div>
      {comingSoonFailed}

      {shown.length > 0 ? (
        <ul aria-label="Problems" className="border-t border-border-token">
          {shown.map((p) =>
            isAvailable(p) ? <ProblemRow key={p.slug} problem={p} /> : <ComingSoonRow key={p.url} problem={p} />,
          )}
        </ul>
      ) : (
        <div className="border-y border-border-token py-8">
          <p className="font-sans text-sm text-fg-mute">No problems match these filters.</p>
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-4"
              onClick={() => setFilters({ topic: null, difficulty: null, status: null })}
            >
              Clear filters
            </Button>
          )}
        </div>
      )}
    </>
  );
}

export default function MeProblemsPage() {
  return (
    <div className="max-w-[960px] space-y-6">
      <StudioPageHeader
        eyebrow="Practice"
        title="Problems"
        description="Write code in the browser, run it against the examples and submit it to check every case."
      />
      <Suspense fallback={<p role="status" className={NOTE}>Loading…</p>}>
        <ProblemList />
      </Suspense>
    </div>
  );
}
