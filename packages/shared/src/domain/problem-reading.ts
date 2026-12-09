// How a member's self-study in a topic compares with the problems of that
// topic they worked on. The admin reads one code per topic; the web maps each
// code to a label and a colour.

export const TOPIC_READINGS = [
  'STUDY_CONFIRMED',
  'HOURS_WITHOUT_RESULT',
  'ALREADY_KNEW_IT',
  'LITTLE_STUDY_STUCK',
  'DID_NOT_PRACTICE',
] as const;

export type TopicReading = (typeof TOPIC_READINGS)[number];

/** The readings that ask the admin to look at the topic. */
export const ATTENTION_READINGS: ReadonlySet<TopicReading> = new Set(['HOURS_WITHOUT_RESULT', 'LITTLE_STUDY_STUCK']);

/**
 * Self-study from this many minutes up counts as having studied the topic.
 * A good and a poor result are both read against this same value.
 */
export const READING_STUDIED_MINUTES = 120;

/**
 * Self-study below this many minutes counts as little. From here up to
 * `READING_STUDIED_MINUTES` the topic is neither "little study" nor "studied",
 * and a result gets no reading.
 */
export const READING_LITTLE_STUDY_MINUTES = 100;

/** A result is read from this many attempted problems up, whatever the self-study. */
export const READING_MIN_ATTEMPTED = 2;

/** Share of the attempted problems that has to be solved for the result to count as good. */
export const READING_GOOD_SOLVED_RATIO = 0.6;

/** Below this share of attempted problems solved, the result counts as poor. */
export const READING_POOR_SOLVED_RATIO = 0.4;

/** A good result has the solution opened first on at most this share of the attempted problems. */
export const READING_GOOD_MAX_SOLUTION_FIRST_RATIO = 1 / 3;

/** With the solution opened first on more than this share of the attempted problems, the result counts as poor. */
export const READING_POOR_SOLUTION_FIRST_RATIO = 0.5;

/** "Already knew it" also asks for this percentage of the solved problems accepted at the first submission. */
export const READING_ALREADY_KNEW_FIRST_TRY_PCT = 50;

export interface TopicReadingInput {
  /** Minutes of self-study the member spent on the topic. */
  selfStudyMinutes: number;
  /** Problems of the topic with at least one submission. */
  attempted: number;
  /** Attempted problems with an accepted submission. */
  solved: number;
  /** Percentage of the solved problems accepted at the first submission; null when none is solved. */
  firstTryPct: number | null;
  /** Attempted problems whose official solution was opened before solving, or opened and not solved. */
  sawSolutionFirst: number;
}

/**
 * The reading of one topic, or null when there is not enough to read.
 *
 * In order:
 * 1. No problem attempted: `DID_NOT_PRACTICE` when there is self-study, else no reading.
 * 2. Fewer than `READING_MIN_ATTEMPTED` attempted: no reading.
 * 3. Self-study from `READING_LITTLE_STUDY_MINUTES` up to, not including,
 *    `READING_STUDIED_MINUTES`: no reading.
 * 4. A good result (solved share from `READING_GOOD_SOLVED_RATIO` up, solution
 *    opened first on at most `READING_GOOD_MAX_SOLUTION_FIRST_RATIO`):
 *    `STUDY_CONFIRMED` when studied; with little study, `ALREADY_KNEW_IT` when
 *    the first-try percentage is from `READING_ALREADY_KNEW_FIRST_TRY_PCT` up,
 *    else no reading.
 * 5. A poor result (solved share under `READING_POOR_SOLVED_RATIO`, or solution
 *    opened first on more than `READING_POOR_SOLUTION_FIRST_RATIO`):
 *    `HOURS_WITHOUT_RESULT` when studied, `LITTLE_STUDY_STUCK` with little study.
 * 6. Anything between a good and a poor result: no reading.
 */
export function readTopic(input: TopicReadingInput): TopicReading | null {
  const { selfStudyMinutes, attempted, solved, firstTryPct, sawSolutionFirst } = input;

  if (attempted <= 0) return selfStudyMinutes > 0 ? 'DID_NOT_PRACTICE' : null;
  if (attempted < READING_MIN_ATTEMPTED) return null;

  const studied = selfStudyMinutes >= READING_STUDIED_MINUTES;
  const littleStudy = selfStudyMinutes < READING_LITTLE_STUDY_MINUTES;
  if (!studied && !littleStudy) return null;

  const solvedRatio = solved / attempted;
  const solutionFirstRatio = sawSolutionFirst / attempted;

  const good = solvedRatio >= READING_GOOD_SOLVED_RATIO && solutionFirstRatio <= READING_GOOD_MAX_SOLUTION_FIRST_RATIO;
  if (good) {
    if (studied) return 'STUDY_CONFIRMED';
    return firstTryPct !== null && firstTryPct >= READING_ALREADY_KNEW_FIRST_TRY_PCT ? 'ALREADY_KNEW_IT' : null;
  }

  const poor = solvedRatio < READING_POOR_SOLVED_RATIO || solutionFirstRatio > READING_POOR_SOLUTION_FIRST_RATIO;
  if (poor) return studied ? 'HOURS_WITHOUT_RESULT' : 'LITTLE_STUDY_STUCK';

  return null;
}
