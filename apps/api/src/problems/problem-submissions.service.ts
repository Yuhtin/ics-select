import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import {
  BATTERY_MISMATCH_CODE,
  describeFailedCase,
  type JsonValue,
  type ProblemLanguage,
  type StoredFailedCase,
  type SubmissionDetail,
  type SubmissionInput,
  type SubmissionSummary,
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
  problemId: true,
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
  problemId: string;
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

/** True for the database error raised when the row's user no longer exists. */
function isMissingUser(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, meta } = err as { code?: unknown; meta?: { field_name?: unknown } };
  return code === 'P2003' && typeof meta?.field_name === 'string' && meta.field_name.includes('userId');
}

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
      select: { id: true, _count: { select: { testCases: true } } },
    });
    if (!problem) throw new NotFoundException('problem not found');

    const total = problem._count.testCases;
    if (input.total !== total) {
      // The client ran a battery that is not the current one; it reloads the cases and runs again.
      throw new BadRequestException({
        error: {
          code: BATTERY_MISMATCH_CODE,
          message: `invalid body — total: expected ${total} cases for this problem`,
          details: { total },
        },
      });
    }

    let row: DetailRow;
    try {
      row = await this.prisma.problemSubmission.create({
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
          elapsedMs: input.elapsedMs,
          evaluatedBy: 'BROWSER',
          verified: false,
        },
        select: DETAIL_SELECT,
      });
    } catch (err) {
      if (isMissingUser(err)) throw new UnauthorizedException('account not found');
      throw err;
    }
    return this.toDetail(row);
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

  private async toDetail(r: DetailRow): Promise<SubmissionDetail> {
    const stored = (r.failedCase ?? null) as StoredFailedCase | null;
    return {
      ...toSummary(r),
      code: r.code,
      failedCase: stored && describeFailedCase(stored, await this.caseAt(r.problemId, stored.index)),
      evaluatedBy: r.evaluatedBy,
      verified: r.verified,
    };
  }

  /** The battery case at a position, counted in the order Submit runs them. */
  private async caseAt(problemId: string, index: number) {
    const [found] = await this.prisma.problemTestCase.findMany({
      where: { problemId },
      orderBy: { order: 'asc' },
      skip: index,
      take: 1,
      select: { args: true, expected: true },
    });
    return found ? { args: found.args as JsonValue[], expected: found.expected as JsonValue } : null;
  }
}
