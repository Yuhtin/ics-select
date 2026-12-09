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
type ProgressStore = Pick<PrismaService, 'problemProgress'>;

/** Creates the member's progress row for the problem when there is none; an existing row is left as it is. */
async function ensureProgress(db: ProgressStore, userId: string, problemId: string): Promise<void> {
  await db.problemProgress.createMany({ data: [{ userId, problemId }], skipDuplicates: true });
}

/** Sets the first-solved time once; a row that already has one keeps it. */
export async function recordFirstSolved(db: ProgressStore, userId: string, problemId: string, at: Date): Promise<void> {
  await ensureProgress(db, userId, problemId);
  await db.problemProgress.updateMany({ where: { userId, problemId, firstSolvedAt: null }, data: { firstSolvedAt: at } });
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
    const row = await this.prisma.problemProgress.findUnique({
      where: { userId_problemId: { userId: user.sub, problemId: problem.id } },
      select: PROGRESS_SELECT,
    });
    if (!row) throw new UnauthorizedException('account not found');
    return toDto(row);
  }

  /**
   * The official solution and its explanation. For a caller with no accepted
   * submission on the problem, the same transaction stores the time of this
   * first view; a time already stored is kept. The solution is returned only
   * after the transaction commits.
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
        await ensureProgress(tx, key.userId, key.problemId);
        const accepted = await tx.problemSubmission.findFirst({
          where: { ...key, verdict: 'ACCEPTED' },
          select: { id: true },
        });
        if (!accepted) {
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
