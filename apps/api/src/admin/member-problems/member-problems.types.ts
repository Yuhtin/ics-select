import type { ItemOutcome, ProblemVerdict } from '@ics-select/prisma';
import type { TopicReading } from '@ics-select/shared';
import type { CockpitRange } from '../cockpit/cockpit.types.js';

/** How the member's work on one problem ended, within the range. */
export type MemberProblemResult =
  | 'FIRST_TRY'
  | 'SOLVED'
  | 'AFTER_SOLUTION'
  | 'NOT_SOLVED'
  | 'NO_SUBMISSION';

export type MemberProblemsStrip = {
  /** Problems with an accepted submission, of the problems with a submission in the range. */
  solved: { value: number; attempted: number; cohortMedian: number | null };
  /** Share of the solved problems accepted at the member's first submission. Null when none is solved. */
  firstTry: { pct: number | null; count: number; cohortMedianPct: number | null };
  /** Submissions in the range that were not accepted. */
  failedSubmissions: { value: number; cohortMedian: number | null };
  /**
   * Median active time up to the first accepted submission, over the solved
   * problems where it was measured. `unmeasured` is how many solved problems
   * have no measurement and stay out of the median.
   */
  medianTimeToSolve: { seconds: number | null; unmeasured: number; cohortMedianSeconds: number | null };
  /** Attempted problems whose official solution was opened before solving, or opened and not solved. */
  sawSolutionFirst: { value: number; cohortMedian: number | null };
  /** Completed self-study plus active time on problems. */
  hoursInvested: {
    selfStudyMinutes: number;
    problemSeconds: number;
    totalMinutes: number;
    cohortMedianMinutes: number | null;
  };
};

export type MemberProblemsTopicItem = {
  planItemId: string;
  title: string;
  minutes: number;
  outcome: ItemOutcome;
};

export type MemberProblemsTopicProblem = {
  slug: string;
  title: string;
  /** Submissions in the range. */
  submissions: number;
  /** Active time on the problem, whole. */
  activeSeconds: number;
  /** Active time up to the first accepted submission; null when not solved or not measured. */
  activeSecondsAtFirstSolve: number | null;
  result: MemberProblemResult;
  /** The submission "View code" opens: the last accepted one in the range, or the last one when none is accepted. */
  code: { submissionId: string; ordinal: number; verdict: ProblemVerdict; createdAt: string } | null;
};

export type MemberProblemsTopic = {
  topicId: string;
  label: string;
  selfStudyMinutes: number;
  /** Minutes of every self-study item listed for the topic, completed or not. */
  plannedMinutes: number;
  problemSeconds: number;
  attempted: number;
  solved: number;
  firstTryPct: number | null;
  medianSolveSeconds: number | null;
  /** Solved problems of the topic with no measured time. */
  unmeasured: number;
  sawSolutionFirst: number;
  reading: TopicReading | null;
  items: MemberProblemsTopicItem[];
  problems: MemberProblemsTopicProblem[];
};

export type MemberProblemsResponse = {
  range: CockpitRange;
  cycleId: string | null;
  /** False when the member has no submission and no active time on problems in the cycle (every cycle, for `all`). */
  hasActivity: boolean;
  /**
   * How many other members of the cycle the cohort medians are taken over.
   * 0 when the member is alone in the cycle and for `all`, where there is no
   * cohort: every median is then null.
   */
  cohortSize: number;
  strip: MemberProblemsStrip;
  topics: MemberProblemsTopic[];
  /** Topics with completed self-study and no problem to practise on; they are not listed. */
  studiedTopicsWithoutProblems: number;
};
