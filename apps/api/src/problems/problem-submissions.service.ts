import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  BATTERY_MISMATCH_CODE,
  describeFailedCase,
  type BatteryCase,
  type JsonValue,
  type ProblemLanguage,
  type StoredFailedCase,
  type SubmissionDetail,
  type SubmissionInput,
  type SubmissionSummary,
} from '@ics-select/shared';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { PrismaService } from '../common/prisma/prisma.service.js';
import { RATE_LIMITED_CODE } from '../common/throttle/user-throttler.guard.js';
import { batteryHash } from './battery-hash.js';
import { isMissingUser, lockProgress, recordFirstSolve, syncFirstSolved } from './problem-progress.service.js';

export interface ProblemBatteryDto {
  /** Fingerprint of these cases; a Submit sends it back with its result. */
  hash: string;
  cases: { args: JsonValue[]; expected: JsonValue }[];
}

/** How many submissions a history request returns at most. */
export const SUBMISSION_HISTORY_LIMIT = 100;

/** Submissions a member can store in any 24 hours, across all problems. */
export const SUBMISSION_DAILY_LIMIT = 500;
const DAY_MS = 24 * 60 * 60 * 1000;

const CASE_SELECT = { order: true, args: true, expected: true };
const ORDERED_CASES = { orderBy: { order: 'asc' as const }, select: CASE_SELECT };

const toBattery = (rows: { order: number; args: unknown; expected: unknown }[]): BatteryCase[] =>
  rows.map((c) => ({ order: c.order, args: c.args as JsonValue[], expected: c.expected as JsonValue }));

const SUMMARY_SELECT = {
  id: true,
  language: true,
  verdict: true,
  passedCases: true,
  totalCases: true,
  elapsedMs: true,
  createdAt: true,
};

const DETAIL_SELECT = {
  ...SUMMARY_SELECT,
  userId: true,
  problemId: true,
  code: true,
  failedCase: true,
  batteryHash: true,
  evaluatedBy: true,
  verified: true,
};

type SummaryRow = {
  id: string;
  language: string;
  verdict: SubmissionSummary['verdict'];
  passedCases: number;
  totalCases: number;
  elapsedMs: number;
  createdAt: Date;
};
type DetailRow = SummaryRow & {
  problemId: string;
  code: string;
  failedCase: unknown;
  batteryHash: string | null;
  evaluatedBy: SubmissionDetail['evaluatedBy'];
  verified: boolean;
};

const toSummary = (r: SummaryRow): SubmissionSummary => ({
  id: r.id,
  language: r.language as ProblemLanguage,
  verdict: r.verdict,
  passed: r.passedCases,
  total: r.totalCases,
  elapsedMs: r.elapsedMs,
  createdAt: r.createdAt.toISOString(),
});

/**
 * Submissions are a record of practice. The reported result is checked for
 * shape and for agreement with the problem's battery, then stored as reported
 * with `verified = false`. The first accepted one sets the member's first-solved
 * time for the problem and the active time they had spent on it by then;
 * nothing here feeds ranking.
 */
@Injectable()
export class ProblemSubmissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every case of the problem, examples first, in the order Submit runs them. */
  async getBattery(slug: string): Promise<ProblemBatteryDto> {
    const problem = await this.prisma.problem.findUnique({ where: { slug }, select: { testCases: ORDERED_CASES } });
    if (!problem) throw new NotFoundException('problem not found');
    const battery = toBattery(problem.testCases);
    return { hash: batteryHash(battery), cases: battery.map(({ args, expected }) => ({ args, expected })) };
  }

  async create(user: JwtStrategyPayload, slug: string, input: SubmissionInput): Promise<SubmissionDetail> {
    const problem = await this.prisma.problem.findUnique({
      where: { slug },
      select: { id: true, testCases: ORDERED_CASES },
    });
    if (!problem) throw new NotFoundException('problem not found');

    const battery = toBattery(problem.testCases);
    const hash = batteryHash(battery);
    const total = battery.length;
    if (input.batteryHash !== hash || input.total !== total) {
      // The client ran a battery that is not the current one; it reloads the cases and runs again.
      throw new BadRequestException({
        error: {
          code: BATTERY_MISMATCH_CODE,
          message: 'invalid body — batteryHash: the cases of this problem have changed',
          details: { total },
        },
      });
    }

    // Counted in the database, so the limit is the same on every instance and after a restart.
    const storedToday = await this.prisma.problemSubmission.count({
      where: { userId: user.sub, createdAt: { gte: new Date(Date.now() - DAY_MS) } },
    });
    if (storedToday >= SUBMISSION_DAILY_LIMIT) {
      throw new HttpException(
        {
          error: {
            code: RATE_LIMITED_CODE,
            message: `You have reached the limit of ${SUBMISSION_DAILY_LIMIT} submissions in 24 hours. Try again later.`,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    let row: DetailRow;
    try {
      // The submission and the first-solved time it may set are stored together.
      row = await this.prisma.$transaction(async (tx) => {
        // An accepted submission holds the member's progress row before it is stored.
        const accepted = input.verdict === 'ACCEPTED';
        if (accepted) await lockProgress(tx, user.sub, problem.id);
        // Whether the member had an accepted submission before this one; a row
        // without its first-solved time takes that earlier submission's time.
        const solvedBefore = accepted && (await syncFirstSolved(tx, user.sub, problem.id));
        const created = await tx.problemSubmission.create({
          data: {
            userId: user.sub,
            problemId: problem.id,
            language: input.language,
            code: input.code,
            verdict: input.verdict,
            passedCases: input.passed,
            totalCases: input.total,
            // Only the position and what the code produced; the case itself stays in the battery.
            failedCase: input.failedCase ?? undefined,
            batteryHash: hash,
            elapsedMs: input.elapsedMs,
            evaluatedBy: 'BROWSER',
            verified: false,
          },
          select: DETAIL_SELECT,
        });
        // The first accepted one sets the first-solved time and the active time up to it.
        if (accepted && !solvedBefore) await recordFirstSolve(tx, user.sub, problem.id, created.id);
        return created;
      });
    } catch (err) {
      if (isMissingUser(err)) throw new UnauthorizedException('account not found');
      throw err;
    }
    return this.toDetail(row, battery);
  }

  /** A member's submissions for the problem, newest first. Members list their own; an admin may name a member. */
  async list(user: JwtStrategyPayload, slug: string, userId?: string): Promise<SubmissionSummary[]> {
    const ownerId = userId ?? user.sub;
    if (user.role !== 'ADMIN' && ownerId !== user.sub) throw new ForbiddenException('not your submissions');

    const problem = await this.prisma.problem.findUnique({ where: { slug }, select: { id: true } });
    if (!problem) throw new NotFoundException('problem not found');

    const rows = await this.prisma.problemSubmission.findMany({
      where: { userId: ownerId, problemId: problem.id },
      orderBy: { createdAt: 'desc' },
      take: SUBMISSION_HISTORY_LIMIT,
      select: SUMMARY_SELECT,
    });
    return rows.map(toSummary);
  }

  /** One submission with its code. Anyone but its owner or an admin gets the same 404 as for an unknown id. */
  async get(user: JwtStrategyPayload, slug: string, id: string): Promise<SubmissionDetail> {
    const row = await this.prisma.problemSubmission.findUnique({
      where: { id },
      select: { ...DETAIL_SELECT, problem: { select: { slug: true } } },
    });
    const readable = row && row.problem.slug === slug && (user.role === 'ADMIN' || row.userId === user.sub);
    if (!readable) throw new NotFoundException('submission not found');
    return this.toDetail(row);
  }

  /**
   * The failing case's input and expected output come from the current
   * battery, by position, only while its fingerprint is the one stored with
   * the submission. Otherwise they are reported as changed.
   */
  private async toDetail(r: DetailRow, current?: BatteryCase[]): Promise<SubmissionDetail> {
    const stored = (r.failedCase ?? null) as StoredFailedCase | null;
    let failedCase: SubmissionDetail['failedCase'] = null;
    if (stored) {
      const battery = current ?? (await this.batteryOf(r.problemId));
      const same = r.batteryHash !== null && r.batteryHash === batteryHash(battery);
      failedCase = describeFailedCase(stored, same ? battery[stored.index] : null);
    }
    return { ...toSummary(r), code: r.code, failedCase, evaluatedBy: r.evaluatedBy, verified: r.verified };
  }

  private async batteryOf(problemId: string): Promise<BatteryCase[]> {
    return toBattery(await this.prisma.problemTestCase.findMany({ where: { problemId }, ...ORDERED_CASES }));
  }
}
