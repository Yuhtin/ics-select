import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  JsonValue,
  ProblemLanguage,
  SubmissionDetail,
  SubmissionFailedCase,
  SubmissionInput,
  SubmissionSummary,
} from '@ics-select/shared';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { PrismaService } from '../common/prisma/prisma.service.js';

export interface ProblemBatteryDto {
  cases: { args: JsonValue[]; expected: JsonValue }[];
}

/** How many submissions a history request returns at most. */
export const SUBMISSION_HISTORY_LIMIT = 100;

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
  code: true,
  failedCase: true,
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
  code: string;
  failedCase: unknown;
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

const toDetail = (r: DetailRow): SubmissionDetail => ({
  ...toSummary(r),
  code: r.code,
  failedCase: (r.failedCase ?? null) as SubmissionFailedCase | null,
  evaluatedBy: r.evaluatedBy,
  verified: r.verified,
});

/**
 * Submissions are a record of practice. The reported result is checked for
 * shape and for agreement with the problem's battery, then stored as reported
 * with `verified = false`. Nothing here feeds progress or ranking.
 */
@Injectable()
export class ProblemSubmissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every case of the problem, examples first, in the order Submit runs them. */
  async getBattery(slug: string): Promise<ProblemBatteryDto> {
    const problem = await this.prisma.problem.findUnique({
      where: { slug },
      select: { testCases: { orderBy: { order: 'asc' }, select: { args: true, expected: true } } },
    });
    if (!problem) throw new NotFoundException('problem not found');
    return {
      cases: problem.testCases.map((c) => ({ args: c.args as JsonValue[], expected: c.expected as JsonValue })),
    };
  }

  async create(user: JwtStrategyPayload, slug: string, input: SubmissionInput): Promise<SubmissionDetail> {
    const problem = await this.prisma.problem.findUnique({
      where: { slug },
      select: { id: true, testCases: { orderBy: { order: 'asc' }, select: { args: true, expected: true } } },
    });
    if (!problem) throw new NotFoundException('problem not found');

    const cases = problem.testCases;
    if (input.total !== cases.length) {
      throw new BadRequestException(`invalid body — total: expected ${cases.length} cases for this problem`);
    }

    // The case itself comes from the battery; the body contributes only what
    // the member's code produced.
    let failedCase: SubmissionFailedCase | undefined;
    if (input.failedCase) {
      const failing = cases[input.failedCase.index];
      if (!failing) throw new BadRequestException('invalid body — failedCase.index: no such case');
      failedCase = {
        index: input.failedCase.index,
        args: failing.args as JsonValue[],
        expected: failing.expected as JsonValue,
        actual: input.failedCase.actual,
        actualOmitted: input.failedCase.actualOmitted,
        error: input.failedCase.error,
      };
    }

    const row = await this.prisma.problemSubmission.create({
      data: {
        userId: user.sub,
        problemId: problem.id,
        language: input.language,
        code: input.code,
        verdict: input.verdict,
        passedCases: input.passed,
        totalCases: input.total,
        failedCase: failedCase as object | undefined,
        elapsedMs: input.elapsedMs,
        evaluatedBy: 'BROWSER',
        verified: false,
      },
      select: DETAIL_SELECT,
    });
    return toDetail(row);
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

  async get(user: JwtStrategyPayload, slug: string, id: string): Promise<SubmissionDetail> {
    const row = await this.prisma.problemSubmission.findUnique({
      where: { id },
      select: { ...DETAIL_SELECT, problem: { select: { slug: true } } },
    });
    if (!row || row.problem.slug !== slug) throw new NotFoundException('submission not found');
    if (user.role !== 'ADMIN' && row.userId !== user.sub) throw new ForbiddenException('not your submission');
    return toDetail(row);
  }
}
