import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { PrismaService } from '../common/prisma/prisma.service.js';

/** The caller's own progress on one problem. */
export interface ProblemProgressDto {
  firstOpenedAt: string;
  /** When the official solution was opened before the problem was solved; null if it never was. */
  solutionViewedAt: string | null;
  /** When the first accepted submission was stored; null if there is none. */
  firstSolvedAt: string | null;
}

export interface ProblemSolutionDto {
  code: string;
  explanation: string;
  progress: ProblemProgressDto;
}

const PROGRESS_SELECT = { firstOpenedAt: true, solutionViewedAt: true, firstSolvedAt: true };
type ProgressRow = { firstOpenedAt: Date; solutionViewedAt: Date | null; firstSolvedAt: Date | null };

const toDto = (r: ProgressRow): ProblemProgressDto => ({
  firstOpenedAt: r.firstOpenedAt.toISOString(),
  solutionViewedAt: r.solutionViewedAt?.toISOString() ?? null,
  firstSolvedAt: r.firstSolvedAt?.toISOString() ?? null,
});

/** The part of the Prisma client the progress writes use: the client itself or a transaction. */
type ProgressStore = Pick<PrismaService, 'problemProgress' | 'problemSubmission'>;
type ProgressTransaction = ProgressStore & Pick<PrismaService, '$queryRaw'>;
type FirstSolveTransaction = Pick<PrismaService, '$executeRaw'>;

/** Creates the member's progress row for the problem when there is none; an existing row is left as it is. */
async function ensureProgress(db: ProgressStore, userId: string, problemId: string): Promise<void> {
  await db.problemProgress.createMany({ data: [{ userId, problemId }], skipDuplicates: true });
}

/**
 * Makes sure the member's progress row exists and holds it until the
 * transaction ends. A solution view and an accepted submission of the same
 * member on the same problem both start with this, so they run one after the
 * other: the one that commits first decides what the other records.
 */
export async function lockProgress(tx: ProgressTransaction, userId: string, problemId: string): Promise<void> {
  await ensureProgress(tx, userId, problemId);
  await tx.$queryRaw`SELECT "id" FROM "ProblemProgress" WHERE "userId" = ${userId} AND "problemId" = ${problemId} FOR UPDATE`;
}

/**
 * Gives a row with no first-solved time the time of the member's earliest
 * accepted submission on the problem, so the value is the first accepted time
 * whenever the row was created. A time already stored is kept. Returns whether
 * the member has an accepted submission.
 */
export async function syncFirstSolved(db: ProgressStore, userId: string, problemId: string): Promise<boolean> {
  const earliest = await db.problemSubmission.findFirst({
    where: { userId, problemId, verdict: 'ACCEPTED' },
    orderBy: { createdAt: 'asc' },
    select: { createdAt: true },
  });
  if (!earliest) return false;
  await db.problemProgress.updateMany({
    where: { userId, problemId, firstSolvedAt: null },
    data: { firstSolvedAt: earliest.createdAt },
  });
  return true;
}

/**
 * Records the member's first accepted submission on the problem: the row takes
 * the submission's time as its first-solved time and, in the same statement,
 * the active seconds counted so far as its time at first solve. A row no pulse
 * has reached has no measured time, so its time at first solve stays null. A
 * row that already has a first-solved time is left as it is, so both values
 * are written once. Called with the member's progress row held.
 */
export async function recordFirstSolve(
  tx: FirstSolveTransaction,
  userId: string,
  problemId: string,
  submissionId: string,
): Promise<void> {
  await tx.$executeRaw`
    UPDATE "ProblemProgress"
    SET "firstSolvedAt" = s."createdAt",
        "activeSecondsAtFirstSolve" =
          CASE WHEN "ProblemProgress"."lastActiveAt" IS NULL THEN NULL ELSE "ProblemProgress"."activeSeconds" END,
        "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
    FROM "ProblemSubmission" s
    WHERE s."id" = ${submissionId}
      AND "ProblemProgress"."userId" = ${userId}
      AND "ProblemProgress"."problemId" = ${problemId}
      AND "ProblemProgress"."firstSolvedAt" IS NULL`;
}

/** True for the database error raised when the row's user no longer exists. */
export function isMissingUser(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, meta } = err as { code?: unknown; meta?: { field_name?: unknown } };
  return code === 'P2003' && typeof meta?.field_name === 'string' && meta.field_name.includes('userId');
}

@Injectable()
export class ProblemProgressService {
  constructor(private readonly prisma: PrismaService) {}

  /** Records that the caller opened the problem, the first time only, and returns their progress on it. */
  async open(user: JwtStrategyPayload, slug: string): Promise<ProblemProgressDto> {
    const problem = await this.prisma.problem.findUnique({ where: { slug }, select: { id: true } });
    if (!problem) throw new NotFoundException('problem not found');
    try {
      await ensureProgress(this.prisma, user.sub, problem.id);
    } catch (err) {
      if (isMissingUser(err)) throw new UnauthorizedException('account not found');
      throw err;
    }
    const where = { userId_problemId: { userId: user.sub, problemId: problem.id } };
    let row = await this.prisma.problemProgress.findUnique({ where, select: PROGRESS_SELECT });
    // A row with no first-solved time takes the time of the member's earliest accepted submission, if any.
    if (row && !row.firstSolvedAt && (await syncFirstSolved(this.prisma, user.sub, problem.id))) {
      row = await this.prisma.problemProgress.findUnique({ where, select: PROGRESS_SELECT });
    }
    if (!row) throw new UnauthorizedException('account not found');
    return toDto(row);
  }

  /**
   * The official solution and its explanation. For a caller with no accepted
   * submission on the problem, the same transaction stores the time of this
   * first view; a time already stored is kept. The transaction holds the
   * caller's progress row from its start, and the solution is returned only
   * after it commits.
   */
  async openSolution(user: JwtStrategyPayload, slug: string): Promise<ProblemSolutionDto> {
    const problem = await this.prisma.problem.findUnique({
      where: { slug },
      select: { id: true, solutionCode: true, solutionExplanation: true },
    });
    if (!problem) throw new NotFoundException('problem not found');
    const key = { userId: user.sub, problemId: problem.id };
    let row: ProgressRow;
    try {
      row = await this.prisma.$transaction(async (tx) => {
        await lockProgress(tx, key.userId, key.problemId);
        // Read once the row is held: an accepted submission committed before this point is seen here.
        const solved = await syncFirstSolved(tx, key.userId, key.problemId);
        if (!solved) {
          await tx.problemProgress.updateMany({
            where: { ...key, solutionViewedAt: null, firstSolvedAt: null },
            data: { solutionViewedAt: new Date() },
          });
        }
        return tx.problemProgress.findUniqueOrThrow({ where: { userId_problemId: key }, select: PROGRESS_SELECT });
      });
    } catch (err) {
      if (isMissingUser(err)) throw new UnauthorizedException('account not found');
      throw err;
    }
    return { code: problem.solutionCode, explanation: problem.solutionExplanation, progress: toDto(row) };
  }
}
