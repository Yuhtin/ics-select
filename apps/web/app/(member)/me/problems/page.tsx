'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { clsx } from 'clsx';
import { CircleCheck, Circle, CircleDot, type LucideIcon } from 'lucide-react';
import { useProblems, type ProblemListItemDto, type ProblemStatus } from '../../../../lib/queries/problems';
import {
  DIFFICULTIES,
  STATUSES,
  knownFilters,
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
          <span className="shrink-0 font-mono text-[11px] uppercase tracking-label text-fg-mute">
            {DIFFICULTY_LABEL[problem.difficulty]}
          </span>
        )}
        <span className="sr-only shrink-0 font-sans text-xs text-fg-soft sm:not-sr-only sm:w-24 sm:text-right">
          {status.label}
        </span>
      </Link>
    </li>
  );
}

function ProblemList() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data, isLoading, error, refetch, isFetching } = useProblems();

  if (isLoading) return <p role="status" className={NOTE}>Loading…</p>;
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
  if (data.length === 0) return <p className={NOTE}>No problems yet.</p>;

  // The filters live in the query string, so a reload or a shared link keeps them.
  const filters = knownFilters(readProblemFilters(searchParams), data);
  const setFilters = (next: Partial<ProblemFilters>) => {
    // Read from the address itself: two changes in a row both count.
    const current = knownFilters(readProblemFilters(new URLSearchParams(window.location.search)), data);
    const query = writeProblemFilters({ ...current, ...next });
    // The App Router keeps useSearchParams in step with the History API.
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const topics = topicsOf(data);
  const shown = visibleProblems(data, filters);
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
      </div>

      {shown.length > 0 ? (
        <ul aria-label="Problems" className="border-t border-border-token">
          {shown.map((p) => (
            <ProblemRow key={p.slug} problem={p} />
          ))}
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
