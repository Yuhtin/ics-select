import type { ItemOutcome, ProblemVerdict } from '@ics-select/prisma';
import { isPositiveOutcome, readTopic } from '@ics-select/shared';
import { canonicalCompletions } from '../../common/completions/canonical-completions.js';
import type {
  MemberProblemResult,
  MemberProblemsStrip,
  MemberProblemsTopic,
  MemberProblemsTopicProblem,
} from './member-problems.types.js';

/** One member's submissions on one problem, as the submissions query returns them. */
export type SubmissionStat = {
  userId: string;
  problemId: string;
  /** Submissions in the range. A row with 0 has submissions in the cycle, outside the range. */
  submissions: number;
  /** Submissions in the range that were not accepted. */
  failed: number;
  /** Position of the first accepted submission among all of the member's on the problem; null while there is none. */
  acceptedAtSubmission: number | null;
  firstAcceptedAt: Date | null;
  solutionViewedAt: Date | null;
  firstSolvedAt: Date | null;
  activeSecondsAtFirstSolve: number | null;
  code: { submissionId: string; ordinal: number; verdict: ProblemVerdict; createdAt: Date } | null;
};

/** One member's active time on one problem whose latest activity is in the cycle. */
export type ActiveStat = {
  userId: string;
  problemId: string;
  activeSeconds: number;
  /** The latest activity is in the range. The time counts only then. */
  inRange: boolean;
  /** The problem was first opened before the cycle started. */
  openedBefore: boolean;
};

/** One self-study item of a member's plan. Items that are themselves a problem are not self-study and are not given here. */
export type StudyRow = {
  userId: string;
  planItemId: string;
  libraryItemId: string;
  title: string;
  outcome: ItemOutcome;
  completedAt: Date | null;
  /** The reported minutes, else the scheduled ones, else the estimate of the material. */
  minutes: number;
  /** The member reported the minutes. */
  reported: boolean;
  topicIds: string[];
};

export type CatalogProblem = { id: string; slug: string; title: string; topicIds: string[] };
export type TopicRef = { id: string; label: string };

export type MemberProblemsInput = {
  memberId: string;
  /**
   * The other members of the cycle: the medians are taken over them, as in the
   * behaviour strip of the same page. Empty when there is no one to compare with.
   */
  cohortIds: readonly string[];
  /** Set for the 7-day range: self-study counts when it was completed from this instant on. */
  windowStart: Date | null;
  /** False for the 7-day range: a reading uses the whole cycle, so no topic gets one. */
  readings: boolean;
  submissions: readonly SubmissionStat[];
  active: readonly ActiveStat[];
  study: readonly StudyRow[];
  problems: readonly CatalogProblem[];
  topics: readonly TopicRef[];
};

/** The middle value, or the mean of the two middle ones. Null for an empty list. */
export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1]! + sorted[mid]!) / 2 : sorted[mid]!;
}

const rounded = (value: number | null): number | null => (value === null ? null : Math.round(value));

const isSolved = (s: SubmissionStat): boolean => s.acceptedAtSubmission !== null;

/** The official solution was opened before the first accepted submission, or opened and the problem is not solved. */
function sawSolutionFirst(s: SubmissionStat): boolean {
  if (s.solutionViewedAt === null) return false;
  if (!isSolved(s)) return true;
  const solvedAt = s.firstSolvedAt ?? s.firstAcceptedAt;
  return solvedAt === null || s.solutionViewedAt.getTime() < solvedAt.getTime();
}

type ProblemTotals = {
  attempted: number;
  solved: number;
  firstTry: number;
  firstTryPct: number | null;
  failed: number;
  medianSolveSeconds: number | null;
  unmeasured: number;
  sawSolutionFirst: number;
};

/** Totals over the problems a member has a submission on, in the range. */
function totalsOf(stats: readonly SubmissionStat[]): ProblemTotals {
  const attempted = stats.filter((s) => s.submissions > 0);
  const solved = attempted.filter(isSolved);
  const firstTry = solved.filter((s) => s.acceptedAtSubmission === 1).length;
  const measured = solved.flatMap((s) => (s.activeSecondsAtFirstSolve === null ? [] : [s.activeSecondsAtFirstSolve]));
  return {
    attempted: attempted.length,
    solved: solved.length,
    firstTry,
    firstTryPct: solved.length === 0 ? null : Math.round((firstTry / solved.length) * 100),
    failed: attempted.reduce((sum, s) => sum + s.failed, 0),
    medianSolveSeconds: rounded(median(measured)),
    unmeasured: solved.length - measured.length,
    sawSolutionFirst: attempted.filter(sawSolutionFirst).length,
  };
}

type StudyItem = StudyRow & { counted: boolean };

/**
 * One row per material of a member's plan: its completion when it has one
 * (a material carried across weeks counts once), else its first row. `counted`
 * marks the rows whose minutes are self-study: the ones with a positive
 * outcome. With a window, a material completed before it is left out.
 */
function selfStudyOf(rows: readonly StudyRow[], windowStart: Date | null): StudyItem[] {
  const completion = new Map(canonicalCompletions(rows).map((r) => [r.libraryItemId, r]));
  const seen = new Set<string>();
  const out: StudyItem[] = [];
  for (const row of rows) {
    if (seen.has(row.libraryItemId)) continue;
    seen.add(row.libraryItemId);
    const shown = completion.get(row.libraryItemId) ?? row;
    const counted = isPositiveOutcome(shown.outcome);
    if (counted && windowStart && !(shown.completedAt && shown.completedAt.getTime() >= windowStart.getTime())) continue;
    out.push({ ...shown, counted });
  }
  return out;
}

const minutesOf = (items: readonly StudyItem[]): number => items.reduce((sum, i) => sum + (i.counted ? i.minutes : 0), 0);
/**
 * Minutes the member spent on the material, for the reading: a skipped item
 * with no reported minutes is completed self-study, and no time was spent on it.
 */
const spentMinutesOf = (items: readonly StudyItem[]): number =>
  minutesOf(items.filter((i) => !(i.outcome === 'SKIPPED' && !i.reported)));
/** Active time of the problems whose latest activity is in the range. */
const secondsOf = (rows: readonly ActiveStat[]): number => rows.reduce((sum, a) => sum + (a.inRange ? a.activeSeconds : 0), 0);

function groupByUser<T extends { userId: string }>(rows: readonly T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const group = out.get(row.userId);
    if (group) group.push(row);
    else out.set(row.userId, [row]);
  }
  return out;
}

function resultOf(s: SubmissionStat | undefined): MemberProblemResult {
  if (!s || s.submissions === 0) return 'NO_SUBMISSION';
  if (!isSolved(s)) return 'NOT_SOLVED';
  if (sawSolutionFirst(s)) return 'AFTER_SOLUTION';
  return s.acceptedAtSubmission === 1 ? 'FIRST_TRY' : 'SOLVED';
}

/**
 * The strip and the per-topic rows of one member, from rows already fetched
 * for the whole cohort. An item or a problem that covers several topics counts
 * in each of them; the strip counts each once.
 */
export function buildMemberProblems(input: MemberProblemsInput): {
  hasActivity: boolean;
  strip: MemberProblemsStrip;
  topics: MemberProblemsTopic[];
  studiedTopicsWithoutProblems: number;
  problemsWithoutTopic: number;
} {
  const { memberId, cohortIds, windowStart } = input;
  const submissionsBy = groupByUser(input.submissions);
  const activeBy = groupByUser(input.active);
  const studyBy = groupByUser(input.study);

  const memberOf = (userId: string) => {
    const totals = totalsOf(submissionsBy.get(userId) ?? []);
    const selfStudyMinutes = minutesOf(selfStudyOf(studyBy.get(userId) ?? [], windowStart));
    const problemSeconds = secondsOf(activeBy.get(userId) ?? []);
    return { totals, selfStudyMinutes, problemSeconds, totalMinutes: selfStudyMinutes + Math.round(problemSeconds / 60) };
  };

  const own = memberOf(memberId);
  const cohort = cohortIds.map(memberOf);
  const hasCohort = cohort.length > 0;
  /** Median over every cohort member. */
  const overAll = (pick: (m: (typeof cohort)[number]) => number): number | null =>
    hasCohort ? median(cohort.map(pick)) : null;
  /** Median over the cohort members the measure exists for. */
  const overDefined = (pick: (m: (typeof cohort)[number]) => number | null): number | null =>
    rounded(median(cohort.flatMap((m) => (pick(m) === null ? [] : [pick(m)!]))));

  const strip: MemberProblemsStrip = {
    solved: { value: own.totals.solved, attempted: own.totals.attempted, cohortMedian: overAll((m) => m.totals.solved) },
    firstTry: {
      pct: own.totals.firstTryPct,
      count: own.totals.firstTry,
      cohortMedianPct: overDefined((m) => m.totals.firstTryPct),
    },
    failedSubmissions: { value: own.totals.failed, cohortMedian: overAll((m) => m.totals.failed) },
    medianTimeToSolve: {
      seconds: own.totals.medianSolveSeconds,
      unmeasured: own.totals.unmeasured,
      cohortMedianSeconds: overDefined((m) => m.totals.medianSolveSeconds),
    },
    sawSolutionFirst: {
      value: own.totals.sawSolutionFirst,
      cohortMedian: overAll((m) => m.totals.sawSolutionFirst),
    },
    hoursInvested: {
      selfStudyMinutes: own.selfStudyMinutes,
      problemSeconds: own.problemSeconds,
      totalMinutes: own.totalMinutes,
      cohortMedianMinutes: rounded(overAll((m) => m.totalMinutes)),
    },
  };

  const ownSubmissions = submissionsBy.get(memberId) ?? [];
  const ownActive = activeBy.get(memberId) ?? [];
  const ownStudy = selfStudyOf(studyBy.get(memberId) ?? [], windowStart);
  const statOf = new Map(ownSubmissions.map((s) => [s.problemId, s]));
  const activeInRange = ownActive.filter((a) => a.inRange && a.activeSeconds > 0);
  const activeOf = new Map(activeInRange.map((a) => [a.problemId, a.activeSeconds]));
  const openedBefore = new Set(activeInRange.filter((a) => a.openedBefore).map((a) => a.problemId));

  // Problems worked on in the range that no listed topic covers.
  const topicIds = new Set(input.topics.map((t) => t.id));
  const inSomeTopic = new Set(input.problems.filter((p) => p.topicIds.some((id) => topicIds.has(id))).map((p) => p.id));
  const workedIds = new Set([...ownSubmissions.filter((s) => s.submissions > 0).map((s) => s.problemId), ...activeOf.keys()]);
  const problemsWithoutTopic = [...workedIds].filter((id) => !inSomeTopic.has(id)).length;

  const topics: MemberProblemsTopic[] = [];
  let studiedTopicsWithoutProblems = 0;
  for (const topic of input.topics) {
    const catalog = input.problems.filter((p) => p.topicIds.includes(topic.id));
    const items = ownStudy.filter((i) => i.topicIds.includes(topic.id));
    const selfStudyMinutes = minutesOf(items);
    const worked = catalog.filter((p) => (statOf.get(p.id)?.submissions ?? 0) > 0 || (activeOf.get(p.id) ?? 0) > 0);
    // A topic is listed when the member worked on one of its problems, or
    // studied it while it has problems to practise on. A studied topic with no
    // problem to practise on is only counted.
    if (worked.length === 0 && catalog.length === 0) {
      if (selfStudyMinutes > 0) studiedTopicsWithoutProblems += 1;
      continue;
    }
    if (worked.length === 0 && selfStudyMinutes === 0) continue;

    const totals = totalsOf(worked.flatMap((p) => statOf.get(p.id) ?? []));
    const problems: MemberProblemsTopicProblem[] = worked
      .map((p) => {
        const stat = statOf.get(p.id);
        const code = stat && stat.submissions > 0 ? stat.code : null;
        return {
          slug: p.slug,
          title: p.title,
          submissions: stat?.submissions ?? 0,
          activeSeconds: activeOf.get(p.id) ?? 0,
          includesEarlierTime: openedBefore.has(p.id),
          activeSecondsAtFirstSolve: stat && isSolved(stat) ? stat.activeSecondsAtFirstSolve : null,
          result: resultOf(stat),
          code: code && { ...code, createdAt: code.createdAt.toISOString() },
        };
      })
      .sort((a, b) => a.title.localeCompare(b.title));

    topics.push({
      topicId: topic.id,
      label: topic.label,
      selfStudyMinutes,
      plannedMinutes: items.reduce((sum, i) => sum + i.minutes, 0),
      problemSeconds: worked.reduce((sum, p) => sum + (activeOf.get(p.id) ?? 0), 0),
      includesEarlierTime: worked.some((p) => openedBefore.has(p.id)),
      attempted: totals.attempted,
      solved: totals.solved,
      firstTryPct: totals.firstTryPct,
      medianSolveSeconds: totals.medianSolveSeconds,
      unmeasured: totals.unmeasured,
      sawSolutionFirst: totals.sawSolutionFirst,
      reading: input.readings
        ? readTopic({
            selfStudyMinutes: spentMinutesOf(items),
            attempted: totals.attempted,
            solved: totals.solved,
            firstTryPct: totals.firstTryPct,
            sawSolutionFirst: totals.sawSolutionFirst,
          })
        : null,
      items: items.map((i) => ({ planItemId: i.planItemId, title: i.title, minutes: i.minutes, outcome: i.outcome })),
      problems,
    });
  }

  return {
    // Over the cycle, whatever the range: the section stays for a member with a quiet week.
    hasActivity: ownSubmissions.length > 0 || ownActive.some((a) => a.activeSeconds > 0),
    strip,
    topics,
    studiedTopicsWithoutProblems,
    problemsWithoutTopic,
  };
}
