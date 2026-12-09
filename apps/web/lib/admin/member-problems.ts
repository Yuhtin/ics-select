import { ATTENTION_READINGS, type ItemOutcome, type TopicReading } from '@ics-select/shared';

/** The outcome tokens of the design system, as text classes. */
export type OutcomeTone = 'done-easy' | 'done-hard' | 'doubts' | 'stuck' | 'skipped' | 'pending';

export const TONE_TEXT: Record<OutcomeTone, string> = {
  'done-easy': 'text-outcome-done-easy',
  'done-hard': 'text-outcome-done-hard',
  doubts: 'text-outcome-doubts',
  stuck: 'text-outcome-stuck',
  skipped: 'text-outcome-skipped',
  pending: 'text-outcome-pending',
};

export const READING_LABEL: Record<TopicReading, { label: string; tone: OutcomeTone; meaning: string }> = {
  STUDY_CONFIRMED: {
    label: 'Study confirmed',
    tone: 'done-easy',
    meaning: 'Studied the topic and solves its problems. The completed hours match what the member can do.',
  },
  HOURS_WITHOUT_RESULT: {
    label: 'Hours without result',
    tone: 'stuck',
    meaning: 'Many completed hours, few problems solved. Worth a conversation, and maybe other material.',
  },
  ALREADY_KNEW_IT: {
    label: 'Already knew it',
    tone: 'doubts',
    meaning: 'Almost no study and solves well. The topic can leave the plan.',
  },
  LITTLE_STUDY_STUCK: {
    label: 'Little study, stuck',
    tone: 'done-hard',
    meaning: 'Material was missing before the problems.',
  },
  DID_NOT_PRACTICE: {
    label: 'Did not practice',
    tone: 'pending',
    meaning: 'Studied the topic and attempted none of its problems.',
  },
};

export type ProblemResult = 'FIRST_TRY' | 'SOLVED' | 'AFTER_SOLUTION' | 'NOT_SOLVED' | 'NO_SUBMISSION';

export const RESULT_LABEL: Record<ProblemResult, { label: string; tone: OutcomeTone }> = {
  FIRST_TRY: { label: 'First try', tone: 'done-easy' },
  SOLVED: { label: 'Solved', tone: 'done-easy' },
  AFTER_SOLUTION: { label: 'After solution', tone: 'done-hard' },
  NOT_SOLVED: { label: 'Not solved', tone: 'stuck' },
  NO_SUBMISSION: { label: 'No submission', tone: 'pending' },
};

export const ITEM_OUTCOME_LABEL: Record<ItemOutcome, { label: string; tone: OutcomeTone }> = {
  DONE_EASY: { label: 'Nailed it', tone: 'done-easy' },
  DONE_HARD: { label: 'Got it (hard)', tone: 'done-hard' },
  DOUBTS: { label: 'Had doubts', tone: 'doubts' },
  STUCK: { label: 'Stuck', tone: 'stuck' },
  SKIPPED: { label: 'Skipped', tone: 'skipped' },
  PENDING: { label: 'Not yet', tone: 'pending' },
};

/** How many of the listed topics have a reading that asks for attention. */
export function topicsNeedingAttention(topics: ReadonlyArray<{ reading: TopicReading | null }>): number {
  return topics.filter((t) => t.reading !== null && ATTENTION_READINGS.has(t.reading)).length;
}

/** Minutes as hours and minutes: `4h10`, `0h40`. */
export function formatHours(minutes: number): string {
  const whole = Math.max(0, Math.round(minutes));
  return `${Math.floor(whole / 60)}h${String(whole % 60).padStart(2, '0')}`;
}

/** Seconds as whole minutes. */
export const secondsToMinutes = (seconds: number): number => Math.round(seconds / 60);

/** A duration in seconds: `45 s` under a minute, else whole minutes, `18 min`. */
export function formatDuration(seconds: number): string {
  return seconds < 60 ? `${Math.round(seconds)} s` : `${secondsToMinutes(seconds)} min`;
}

/** A count that may be the mean of two: `3`, `2.5`. */
export const formatCount = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(1));

export type Delta = { kind: 'up' | 'down' | 'mute'; text: string };

/** The line under a value with no cohort to compare with. */
export const NO_COMPARISON: Delta = { kind: 'mute', text: '—' };

/**
 * The comparison of a value with the cohort median, in the wording of the
 * behaviour strip. The arrow follows the value; the colour follows whether
 * that direction is good (`higher`), bad (`lower`), or neither (`neutral`).
 */
export function cohortDelta(
  value: number | null,
  cohort: number | null,
  better: 'higher' | 'lower' | 'neutral',
  format: (n: number) => string = formatCount,
): Delta {
  if (cohort === null) return NO_COMPARISON;
  if (value === null) return { kind: 'mute', text: `cohort ${format(cohort)}` };
  const diff = value - cohort;
  if (diff === 0) return { kind: 'mute', text: `= cohort ${format(cohort)}` };
  const good = better === 'neutral' ? null : (diff > 0) === (better === 'higher');
  return {
    kind: good === null ? 'mute' : good ? 'up' : 'down',
    text: `${diff < 0 ? '↓' : '↑'} ${format(Math.abs(diff))} vs cohort ${format(cohort)}`,
  };
}

/** Longest code the read-only viewer shows. */
export const CODE_DISPLAY_MAX_LENGTH = 20_000;

/** The code as shown: whole, or its first `CODE_DISPLAY_MAX_LENGTH` characters. */
export function displayCode(code: string): { text: string; truncated: boolean } {
  return code.length > CODE_DISPLAY_MAX_LENGTH
    ? { text: code.slice(0, CODE_DISPLAY_MAX_LENGTH), truncated: true }
    : { text: code, truncated: false };
}
