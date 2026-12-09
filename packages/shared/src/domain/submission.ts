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
} from './judge.js';

export const SUBMISSION_CODE_MAX_LENGTH = 50_000;
export const SUBMISSION_ERROR_MAX_LENGTH = 4_000;
/** Limits for the stored output of the failing case. */
export const SUBMISSION_ACTUAL_BOUNDS: JsonBounds = { maxDepth: 32, maxSize: 10_000 };

// Every verdict a stored submission can have. It covers the judge's verdicts
// and is declared on its own because it mirrors the database enum.
export const SUBMISSION_VERDICTS = [
  'ACCEPTED',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'RUNTIME_ERROR',
  'CONSTRAINT_VIOLATED',
] as const;
export type SubmissionVerdict = (typeof SUBMISSION_VERDICTS)[number];

// Fails to compile if the judge gains a verdict that cannot be stored.
const JUDGE_VERDICTS: readonly SubmissionVerdict[] = VERDICTS;
void JUDGE_VERDICTS;

/** Verdicts whose failing case carries a message instead of an output. */
const hasMessage = (verdict: string): boolean =>
  verdict !== 'ACCEPTED' && verdict !== 'WRONG_ANSWER' && verdict !== 'TIME_LIMIT_EXCEEDED';

export const EVALUATION_ORIGINS = ['BROWSER'] as const;
export type EvaluationOrigin = (typeof EVALUATION_ORIGINS)[number];

const FailedCaseInputSchema = z
  .object({
    index: z.number().int().min(0),
    actual: z.custom<JsonValue>(
      (v) => isBoundedJson(v, SUBMISSION_ACTUAL_BOUNDS),
      'must be a JSON value within the size and depth limits',
    ),
    /** True when the output was left out because it exceeds the limits. */
    actualOmitted: z.boolean(),
    error: z.string().max(SUBMISSION_ERROR_MAX_LENGTH).nullable(),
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
    code: z.string().min(1).max(SUBMISSION_CODE_MAX_LENGTH),
    verdict: z.enum(SUBMISSION_VERDICTS),
    passed: z.number().int().min(0),
    total: z.number().int().min(1),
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

/** The failing case as stored and shown: what the case was and what the code produced. */
export interface SubmissionFailedCase {
  index: number;
  args: JsonValue[];
  expected: JsonValue;
  actual: JsonValue;
  actualOmitted: boolean;
  error: string | null;
}

export interface SubmissionSummary {
  id: string;
  language: ProblemLanguage;
  verdict: SubmissionVerdict;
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

/** Builds the Submit body from the judgement of a run against the full battery. */
export function buildSubmissionInput(code: string, language: ProblemLanguage, judgement: Judgement): SubmissionInput {
  const elapsedMs = Math.round(judgement.cases.reduce((sum, c) => sum + c.elapsedMs, 0));
  const base = { language, code, verdict: judgement.verdict, passed: judgement.passed, total: judgement.total, elapsedMs };
  const failed = judgement.failedIndex === null ? undefined : judgement.cases[judgement.failedIndex];
  if (!failed || judgement.verdict === 'ACCEPTED') return { ...base, failedCase: null };

  const isWrongAnswer = judgement.verdict === 'WRONG_ANSWER';
  const keepsActual = isWrongAnswer && isBoundedJson(failed.actual, SUBMISSION_ACTUAL_BOUNDS);
  return {
    ...base,
    failedCase: {
      index: failed.index,
      actual: keepsActual ? failed.actual : null,
      actualOmitted: isWrongAnswer && !keepsActual,
      error: hasMessage(judgement.verdict)
        ? (failed.error ?? 'Unknown error').slice(0, SUBMISSION_ERROR_MAX_LENGTH)
        : null,
    },
  };
}
