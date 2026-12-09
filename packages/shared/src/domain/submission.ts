// A submission is the record of one Submit: the code plus the result of
// judging it against a problem's full battery. This module holds the shape of
// that record, its limits, and the pure functions that build and check it.

import { z } from 'zod';
import { isBoundedJson, type JsonBounds } from './bounded-json.js';
import {
  CASE_TIME_LIMIT_MS,
  PROBLEM_LANGUAGES,
  VERDICTS,
  type JsonValue,
  type Judgement,
  type ProblemLanguage,
  type Verdict,
} from './judge.js';
import { isStorableJson, isStorableText, toStorableJson, toStorableText } from './storable-text.js';

export const SUBMISSION_CODE_MAX_LENGTH = 50_000;
export const SUBMISSION_ERROR_MAX_LENGTH = 4_000;
/** Limits for the stored output of the failing case. */
export const SUBMISSION_ACTUAL_BOUNDS: JsonBounds = { maxDepth: 32, maxSize: 10_000 };
/**
 * Limits for the failing case's input and expected output when a submission
 * is read. A larger case is reported as omitted instead of being sent.
 */
export const SUBMISSION_CASE_DISPLAY_BOUNDS: JsonBounds = { maxDepth: 32, maxSize: 4_000 };

/** Error code of a Submit judged against a battery that is not the problem's current one. */
export const BATTERY_MISMATCH_CODE = 'BATTERY_MISMATCH';

/** A battery fingerprint: a SHA-256 digest in lowercase hex. */
export const BATTERY_HASH_PATTERN = /^[0-9a-f]{64}$/;

/** Why the input and expected output of a failing case are not shown. */
export const CASE_OMITTED_REASONS = ['TOO_LARGE', 'CHANGED'] as const;
export type CaseOmittedReason = (typeof CASE_OMITTED_REASONS)[number];

export interface BatteryCase {
  order: number;
  args: JsonValue[];
  expected: JsonValue;
}

function canonical(value: JsonValue): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k] as JsonValue)}`).join(',')}}`;
}

/**
 * The text a battery's fingerprint is computed from: every case's order,
 * input and expected output, in the given sequence. Object keys are sorted,
 * so two readings of the same battery give the same text.
 */
export function batteryFingerprintSource(cases: readonly BatteryCase[]): string {
  return `[${cases.map((c) => `[${c.order},${canonical(c.args)},${canonical(c.expected)}]`).join(',')}]`;
}

export const EVALUATION_ORIGINS = ['BROWSER'] as const;
export type EvaluationOrigin = (typeof EVALUATION_ORIGINS)[number];

/** Verdicts whose failing case carries a message instead of an output. */
const hasMessage = (verdict: Verdict): boolean => verdict === 'RUNTIME_ERROR' || verdict === 'CONSTRAINT_VIOLATED';

const STORABLE = 'must not contain U+0000 or unpaired surrogates';

const FailedCaseInputSchema = z
  .object({
    index: z.number().int().min(0),
    actual: z.custom<JsonValue>(
      (v) => isBoundedJson(v, SUBMISSION_ACTUAL_BOUNDS) && isStorableJson(v),
      'must be a JSON value within the size and depth limits, without U+0000 or unpaired surrogates',
    ),
    /** True when the output was left out because it exceeds the limits. */
    actualOmitted: z.boolean(),
    error: z.string().max(SUBMISSION_ERROR_MAX_LENGTH).refine(isStorableText, STORABLE).nullable(),
  })
  .strict();

/**
 * Body of a Submit. Besides the shape and the limits, the fields must agree
 * with each other the way a judgement that stops at the first failing case
 * produces them.
 */
export const SubmissionInputSchema = z
  .object({
    language: z.enum(PROBLEM_LANGUAGES),
    code: z.string().min(1).max(SUBMISSION_CODE_MAX_LENGTH).refine(isStorableText, STORABLE),
    verdict: z.enum(VERDICTS),
    passed: z.number().int().min(0),
    total: z.number().int().min(1),
    /** Fingerprint of the battery the code was judged against, as served with the cases. */
    batteryHash: z.string().regex(BATTERY_HASH_PATTERN, 'must be a battery fingerprint'),
    failedCase: FailedCaseInputSchema.nullable(),
    elapsedMs: z.number().int().min(0),
  })
  .strict()
  .superRefine((s, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: path.split('.'), message });

    if (s.passed > s.total) issue('passed', 'cannot exceed total');
    // At most one case past the last one that passed is executed.
    const executed = Math.min(s.passed + 1, s.total);
    if (s.elapsedMs > executed * CASE_TIME_LIMIT_MS) issue('elapsedMs', 'exceeds the time limit of the executed cases');

    if (s.verdict === 'ACCEPTED') {
      if (s.passed !== s.total) issue('passed', 'an accepted submission passes every case');
      if (s.failedCase !== null) issue('failedCase', 'an accepted submission has no failing case');
      return;
    }
    if (s.passed >= s.total) issue('passed', 'a failed submission cannot pass every case');
    const f = s.failedCase;
    if (f === null) {
      issue('failedCase', 'a failed submission reports its failing case');
      return;
    }
    if (f.index !== s.passed) issue('failedCase.index', 'the failing case is the one right after the passed ones');
    if (f.actualOmitted && f.actual !== null) issue('failedCase.actual', 'an omitted output is null');
    if (hasMessage(s.verdict)) {
      if (f.error === null) issue('failedCase.error', 'this verdict carries a message');
    } else if (f.error !== null) {
      issue('failedCase.error', 'this verdict carries no message');
    }
    if (s.verdict !== 'WRONG_ANSWER' && (f.actual !== null || f.actualOmitted)) {
      issue('failedCase.actual', 'only a wrong answer carries an output');
    }
  });

export type SubmissionInput = z.infer<typeof SubmissionInputSchema>;

/** What is stored about the failing case: its position and what the code produced. */
export type StoredFailedCase = NonNullable<SubmissionInput['failedCase']>;

/**
 * The failing case as shown: the stored part plus the case's input and
 * expected output, read from the battery by position. They are left out
 * (`caseOmitted`, both null) when they exceed SUBMISSION_CASE_DISPLAY_BOUNDS
 * (`TOO_LARGE`) or when the battery is no longer the one the submission was
 * judged against (`CHANGED`).
 */
export interface SubmissionFailedCase extends StoredFailedCase {
  args: JsonValue[] | null;
  expected: JsonValue | null;
  caseOmitted: boolean;
  caseOmittedReason: CaseOmittedReason | null;
}

export interface SubmissionSummary {
  id: string;
  language: ProblemLanguage;
  verdict: Verdict;
  passed: number;
  total: number;
  elapsedMs: number;
  createdAt: string;
}

export interface SubmissionDetail extends SubmissionSummary {
  code: string;
  failedCase: SubmissionFailedCase | null;
  evaluatedBy: EvaluationOrigin;
  verified: boolean;
}

/**
 * Joins a stored failing case with its case from the battery, within the
 * display bounds. Pass no case when the battery is not the one the submission
 * was judged against.
 */
export function describeFailedCase(
  stored: StoredFailedCase,
  batteryCase: { args: JsonValue[]; expected: JsonValue } | null | undefined,
): SubmissionFailedCase {
  const reason: CaseOmittedReason | null = !batteryCase
    ? 'CHANGED'
    : isBoundedJson(batteryCase.args, SUBMISSION_CASE_DISPLAY_BOUNDS) &&
        isBoundedJson(batteryCase.expected, SUBMISSION_CASE_DISPLAY_BOUNDS)
      ? null
      : 'TOO_LARGE';
  const shown = batteryCase && reason === null ? batteryCase : null;
  return {
    index: stored.index,
    actual: stored.actual,
    actualOmitted: stored.actualOmitted,
    error: stored.error,
    args: shown ? shown.args : null,
    expected: shown ? shown.expected : null,
    caseOmitted: reason !== null,
    caseOmittedReason: reason,
  };
}

/**
 * Builds the Submit body from the judgement of a run against the full
 * battery. Text produced by the member's code is made storable, each case's
 * time is capped at the per-case limit, and an output above the stored limit
 * is left out. `batteryHash` is the fingerprint served with the cases that
 * were run.
 */
export function buildSubmissionInput(
  code: string,
  language: ProblemLanguage,
  judgement: Judgement,
  batteryHash: string,
): SubmissionInput {
  const elapsedMs = Math.round(
    judgement.cases.reduce((sum, c) => sum + Math.min(Math.max(c.elapsedMs, 0), CASE_TIME_LIMIT_MS), 0),
  );
  const base = {
    language,
    code: toStorableText(code),
    verdict: judgement.verdict,
    passed: judgement.passed,
    total: judgement.total,
    batteryHash,
    elapsedMs,
  };
  const failed = judgement.failedIndex === null ? undefined : judgement.cases[judgement.failedIndex];
  if (!failed || judgement.verdict === 'ACCEPTED') return { ...base, failedCase: null };

  const isWrongAnswer = judgement.verdict === 'WRONG_ANSWER';
  // Checked before it is copied, so an oversized output is never walked twice.
  const keepsActual = isWrongAnswer && isBoundedJson(failed.actual, SUBMISSION_ACTUAL_BOUNDS);
  return {
    ...base,
    failedCase: {
      index: failed.index,
      actual: keepsActual ? toStorableJson(failed.actual) : null,
      actualOmitted: isWrongAnswer && !keepsActual,
      error: hasMessage(judgement.verdict)
        ? toStorableText((failed.error ?? 'Unknown error').slice(0, SUBMISSION_ERROR_MAX_LENGTH))
        : null,
    },
  };
}
