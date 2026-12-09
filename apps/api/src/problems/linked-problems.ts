import { Prisma } from '@ics-select/prisma';
import type { PrismaService } from '../common/prisma/prisma.service.js';
import type { ProblemStatus } from './problems.service.js';

/** The problem linked to a library item, with one member's own progress on it. */
export interface LinkedProblemDto {
  slug: string;
  status: ProblemStatus;
  /** How many submissions the member has stored on the problem. */
  submissions: number;
  /** Position of the member's first accepted submission among their own (1 = the first one); null while there is none. */
  acceptedAtSubmission: number | null;
  /** True when the official solution was opened before the first accepted submission. */
  solvedAfterViewingSolution: boolean;
}

type SubmissionTotals = {
  problemId: string;
  submissions: number;
  acceptedAtSubmission: number | null;
  firstAcceptedAt: Date | null;
};

type LinkedProblemsStore = Pick<PrismaService, 'problem' | 'problemProgress' | '$queryRaw'>;

/**
 * The problems linked to the given library items, keyed by library item id,
 * each with the progress of `userId` alone. Items with no problem are absent
 * from the map. The number of queries does not depend on how many items are
 * given: one for the problems, then one for the member's submissions and one
 * for their progress rows, both skipped when no item has a problem.
 */
export async function linkedProblemsFor(
  db: LinkedProblemsStore,
  userId: string,
  libraryItemIds: readonly string[],
): Promise<Map<string, LinkedProblemDto>> {
  const linked = new Map<string, LinkedProblemDto>();
  const itemIds = [...new Set(libraryItemIds)];
  if (itemIds.length === 0) return linked;

  const problems = await db.problem.findMany({
    where: { libraryItemId: { in: itemIds } },
    select: { id: true, slug: true, libraryItemId: true },
  });
  if (problems.length === 0) return linked;
  const problemIds = problems.map((p) => p.id);

  const [totals, progress] = await Promise.all([
    // Per problem: how many submissions the member has, and the position and
    // time of the first accepted one in the order they were stored.
    db.$queryRaw<SubmissionTotals[]>`
      SELECT s."problemId",
             COUNT(*)::int AS "submissions",
             (MIN(s."position") FILTER (WHERE s."verdict" = 'ACCEPTED'))::int AS "acceptedAtSubmission",
             MIN(s."createdAt") FILTER (WHERE s."verdict" = 'ACCEPTED') AS "firstAcceptedAt"
      FROM (
        SELECT "problemId", "verdict", "createdAt",
               ROW_NUMBER() OVER (PARTITION BY "problemId" ORDER BY "createdAt", "id") AS "position"
        FROM "ProblemSubmission"
        WHERE "userId" = ${userId} AND "problemId" IN (${Prisma.join(problemIds)})
      ) s
      GROUP BY s."problemId"`,
    db.problemProgress.findMany({
      where: { userId, problemId: { in: problemIds } },
      select: { problemId: true, solutionViewedAt: true, firstSolvedAt: true },
    }),
  ]);
  const totalsOf = new Map(totals.map((t) => [t.problemId, t]));
  const progressOf = new Map(progress.map((p) => [p.problemId, p]));

  for (const p of problems) {
    if (!p.libraryItemId) continue;
    const t = totalsOf.get(p.id);
    const row = progressOf.get(p.id);
    const submissions = t?.submissions ?? 0;
    const acceptedAtSubmission = t?.acceptedAtSubmission ?? null;
    // The stored first-solved time when there is one, else the time of the first accepted submission.
    const solvedAt = acceptedAtSubmission === null ? null : (row?.firstSolvedAt ?? t?.firstAcceptedAt ?? null);
    const viewedAt = row?.solutionViewedAt ?? null;
    linked.set(p.libraryItemId, {
      slug: p.slug,
      status: acceptedAtSubmission !== null ? 'SOLVED' : submissions > 0 ? 'ATTEMPTED' : 'NOT_STARTED',
      submissions,
      acceptedAtSubmission,
      // Same rule as the problem page: a view strictly earlier than the first solve.
      solvedAfterViewingSolution: viewedAt !== null && solvedAt !== null && viewedAt.getTime() < solvedAt.getTime(),
    });
  }
  return linked;
}
