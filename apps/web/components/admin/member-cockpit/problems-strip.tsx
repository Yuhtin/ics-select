import { KpiCell } from './kpi-cell';
import { cohortDelta, formatDuration, formatHours, secondsToMinutes } from '../../../lib/admin/member-problems';
import type { MemberProblemsResponse } from '../../../lib/queries/admin-member-problems';

const RANGE_LABEL: Record<MemberProblemsResponse['range'], string> = {
  cycle: 'this cycle',
  '7d': 'last 7 days',
  all: 'all cycles',
};

const pct = (n: number) => `${Math.round(n)}%`;

export function ProblemsStrip({ data }: { data: MemberProblemsResponse }) {
  const { strip, range, cohortSize } = data;
  const time = strip.medianTimeToSolve;
  const hours = strip.hoursInvested;
  const [timeValue, timeUnit] = time.seconds === null ? ['—', undefined] : formatDuration(time.seconds).split(' ');

  return (
    <section data-testid="problems-strip" className="bg-surface border border-border-token rounded-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-border-token">
        <p className="font-sans text-xs text-fg-mute font-medium">Problems · {RANGE_LABEL[range]}</p>
        {cohortSize > 0 && <p className="font-sans text-xs text-fg-mute">vs cohort median</p>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 [&>div]:border-r [&>div]:border-border-token">
        <KpiCell
          label="Solved"
          value={String(strip.solved.value)}
          fraction={`/ ${strip.solved.attempted}`}
          delta={cohortDelta(strip.solved.value, strip.solved.cohortMedian, 'higher')}
        />
        <KpiCell
          label="First try"
          value={strip.firstTry.pct === null ? '—' : pct(strip.firstTry.pct)}
          delta={cohortDelta(strip.firstTry.pct, strip.firstTry.cohortMedianPct, 'higher', pct)}
        />
        <KpiCell
          label="Failed submissions"
          value={String(strip.failedSubmissions.value)}
          delta={cohortDelta(strip.failedSubmissions.value, strip.failedSubmissions.cohortMedian, 'neutral')}
        />
        <KpiCell
          label="Median time to solve"
          value={timeValue ?? '—'}
          fraction={timeUnit}
          delta={cohortDelta(time.seconds, time.cohortMedianSeconds, 'lower', formatDuration)}
          note={time.unmeasured > 0 ? `${time.unmeasured} solved without a measured time` : undefined}
        />
        <KpiCell
          label="Saw solution first"
          value={String(strip.sawSolutionFirst.value)}
          delta={cohortDelta(strip.sawSolutionFirst.value, strip.sawSolutionFirst.cohortMedian, 'lower')}
        />
        <KpiCell
          label="Hours invested"
          value={formatHours(hours.totalMinutes)}
          delta={cohortDelta(hours.totalMinutes, hours.cohortMedianMinutes, 'higher', formatHours)}
          note={`${formatHours(hours.selfStudyMinutes)} study + ${formatHours(secondsToMinutes(hours.problemSeconds))} problems`}
        />
      </div>
      {range === '7d' && (
        <p data-testid="problems-time-note" className="border-t border-border-token px-5 py-2.5 font-sans text-xs text-fg-mute">
          Time on problems has no daily history: it is shown as the cycle total.
        </p>
      )}
    </section>
  );
}
