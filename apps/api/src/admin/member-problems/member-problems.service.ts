import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type ProblemVerdict } from '@ics-select/prisma';
import { resolveActiveMembership } from '../../common/cycle/active-cycle.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';
import type { CockpitRange } from '../cockpit/cockpit.types.js';
import {
  buildMemberProblems,
  type ActiveStat,
  type StudyRow,
  type SubmissionStat,
} from './member-problems.aggregate.js';
import type { MemberProblemsResponse } from './member-problems.types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function mondayUTC(d: Date): Date {
  const out = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = out.getUTCDay();
  out.setUTCDate(out.getUTCDate() + (day === 0 ? -6 : 1 - day));
  return out;
}

/**
 * An instant as the text of a `timestamp` value in UTC. The columns compared
 * with it are `timestamp without time zone` written in UTC, so the comparison
 * reads the same whatever the time zone of the database session.
 */
const utcText = (d: Date | null): string | null => (d === null ? null : d.toISOString().slice(0, 23));

type SubmissionRow = {
  userId: string;
  problemId: string;
  submissions: number;
  failed: number;
  acceptedAtSubmission: number | null;
  firstAcceptedAt: Date | null;
  codeSubmissionId: string | null;
  codeOrdinal: number | null;
  codeVerdict: ProblemVerdict | null;
  codeCreatedAt: Date | null;
  solutionViewedAt: Date | null;
  firstSolvedAt: Date | null;
  activeSecondsAtFirstSolve: number | null;
};

const EMPTY_STRIP: MemberProblemsResponse['strip'] = {
  solved: { value: 0, attempted: 0, cohortMedian: null },
  firstTry: { pct: null, count: 0, cohortMedianPct: null },
  failedSubmissions: { value: 0, cohortMedian: null },
  medianTimeToSolve: { seconds: null, unmeasured: 0, cohortMedianSeconds: null },
  sawSolutionFirst: { value: 0, cohortMedian: null },
  hoursInvested: { selfStudyMinutes: 0, problemSeconds: 0, totalMinutes: 0, cohortMedianMinutes: null },
};

/**
 * The "Problems" section of the admin member page: what a member did on the
 * problems next to the self-study of the same topics, with the medians of the
 * members of the same cycle.
 *
 * The cycle and the range are resolved as the cockpit resolves them. `cycle`
 * covers the cycle from the Monday of its first week until now or the end of
 * its last day, whichever comes first; `7d` the last seven days of that;
 * `all` every cycle the member was in, without a cohort. The range applies to
 * submissions by the time they were stored and to self-study by the time it
 * was completed. Active time on a problem has no daily history: it is counted
 * whole, for the problems whose latest activity is in the range.
 *
 * The number of queries does not depend on the size of the cohort, of the
 * plans or of the catalog.
 */
@Injectable()
export class MemberProblemsService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    memberId: string,
    cycleIdParam: string | null,
    range: CockpitRange,
    now: Date = new Date(),
  ): Promise<MemberProblemsResponse> {
    const member = await this.prisma.user.findUnique({ where: { id: memberId }, select: { id: true } });
    if (!member) throw new NotFoundException('member not found');

    const membership = cycleIdParam
      ? await this.prisma.cycleMembership.findFirst({
          where: { userId: memberId, cycleId: cycleIdParam },
          include: { cycle: true },
        })
      : await resolveActiveMembership(this.prisma, memberId, now);
    if (!membership) {
      return {
        range,
        cycleId: null,
        hasActivity: false,
        cohortSize: 0,
        strip: EMPTY_STRIP,
        topics: [],
        studiedTopicsWithoutProblems: 0,
        problemsWithoutTopic: 0,
      };
    }

    const cycle = membership.cycle;
    const allCycles = range === 'all';
    // The cohort is the other members of the cycle, as in the cockpit. `all`
    // has none: medians are defined among the members of one cycle.
    const [cohortIds, cycleIds] = await Promise.all([
      allCycles
        ? Promise.resolve<string[]>([])
        : this.prisma.cycleMembership
            .findMany({
              where: { cycleId: cycle.id, NOT: { userId: memberId } },
              select: { userId: true },
              orderBy: { userId: 'asc' },
            })
            .then((rows) => rows.map((r) => r.userId)),
      allCycles
        ? this.prisma.cycleMembership
            .findMany({ where: { userId: memberId }, select: { cycleId: true } })
            .then((rows) => rows.map((r) => r.cycleId))
        : Promise.resolve([cycle.id]),
    ]);
    const userIds = [memberId, ...cohortIds];

    const scopeStart = allCycles ? null : mondayUTC(cycle.startsAt);
    // `endsAt` is the UTC midnight that starts the last day of the cycle.
    const until = allCycles ? now : new Date(Math.min(now.getTime(), cycle.endsAt.getTime() + DAY_MS - 1));
    const windowStart = range === '7d' ? new Date(now.getTime() - 7 * DAY_MS) : null;
    // Submissions count from the later of the two starts.
    const rangeStart =
      windowStart && scopeStart ? new Date(Math.max(windowStart.getTime(), scopeStart.getTime())) : scopeStart;

    const [submissionRows, active, plans, problems, topics] = await Promise.all([
      this.submissionStats(userIds, scopeStart, rangeStart, until),
      this.activeStats(userIds, scopeStart, rangeStart, until),
      this.prisma.weeklyPlan.findMany({
        where: { userId: { in: userIds }, cycleId: { in: cycleIds }, weekStart: { lte: until } },
        orderBy: { weekStart: 'asc' },
        select: {
          userId: true,
          items: {
            orderBy: { order: 'asc' },
            select: {
              id: true,
              libraryItemId: true,
              outcome: true,
              completedAt: true,
              scheduledMinutes: true,
              actualMinutes: true,
              libraryItem: {
                select: {
                  title: true,
                  estimatedMinutes: true,
                  topics: { select: { topicId: true } },
                  problem: { select: { id: true } },
                },
              },
            },
          },
        },
      }),
      this.prisma.problem.findMany({
        select: { id: true, slug: true, title: true, libraryItem: { select: { topics: { select: { topicId: true } } } } },
      }),
      this.prisma.topic.findMany({ orderBy: { order: 'asc' }, select: { id: true, label: true } }),
    ]);

    const submissions: SubmissionStat[] = submissionRows.map((r) => ({
      userId: r.userId,
      problemId: r.problemId,
      submissions: r.submissions,
      failed: r.failed,
      acceptedAtSubmission: r.acceptedAtSubmission,
      firstAcceptedAt: r.firstAcceptedAt,
      solutionViewedAt: r.solutionViewedAt,
      firstSolvedAt: r.firstSolvedAt,
      activeSecondsAtFirstSolve: r.activeSecondsAtFirstSolve,
      code:
        r.codeSubmissionId && r.codeOrdinal !== null && r.codeVerdict && r.codeCreatedAt
          ? { submissionId: r.codeSubmissionId, ordinal: r.codeOrdinal, verdict: r.codeVerdict, createdAt: r.codeCreatedAt }
          : null,
    }));

    // A plan item whose material is itself a problem is practice, measured by
    // the active time on the problem: it is not counted as self-study too.
    const study: StudyRow[] = plans.flatMap((plan) =>
      plan.items
        .filter((item) => item.libraryItem.problem === null)
        .map((item) => {
          // An item completed after the end of the range was still open in it.
          const later = item.completedAt !== null && item.completedAt.getTime() > until.getTime();
          return {
            userId: plan.userId,
            planItemId: item.id,
            libraryItemId: item.libraryItemId,
            title: item.libraryItem.title,
            outcome: later ? ('PENDING' as const) : item.outcome,
            completedAt: later ? null : item.completedAt,
            minutes: item.actualMinutes ?? item.scheduledMinutes ?? item.libraryItem.estimatedMinutes ?? 0,
            reported: !later && item.actualMinutes !== null,
            topicIds: item.libraryItem.topics.map((t) => t.topicId),
          };
        }),
    );

    const built = buildMemberProblems({
      memberId,
      cohortIds,
      windowStart,
      readings: range !== '7d',
      submissions,
      active,
      study,
      problems: problems.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        topicIds: p.libraryItem?.topics.map((t) => t.topicId) ?? [],
      })),
      topics,
    });
    return { range, cycleId: cycle.id, cohortSize: cohortIds.length, ...built };
  }

  /**
   * Per member and problem with a submission in the scope: the submissions in
   * the range and how many of them failed, the position and the time of the
   * first accepted one among all the member's submissions on the problem up to
   * `until`, the submission "View code" opens (the last accepted one in the
   * range, else the last one), and the member's progress on the problem as it
   * was at `until`.
   */
  private submissionStats(
    userIds: string[],
    scopeStart: Date | null,
    rangeStart: Date | null,
    until: Date,
  ): Promise<SubmissionRow[]> {
    const scope = utcText(scopeStart);
    const from = utcText(rangeStart);
    const end = utcText(until);
    return this.prisma.$queryRaw<SubmissionRow[]>(Prisma.sql`
      WITH ranked AS (
        SELECT s."id", s."userId", s."problemId", s."verdict", s."createdAt",
               ROW_NUMBER() OVER (PARTITION BY s."userId", s."problemId" ORDER BY s."createdAt", s."id") AS "position",
               (${scope}::timestamp IS NULL OR s."createdAt" >= ${scope}::timestamp) AS "inScope",
               (${from}::timestamp IS NULL OR s."createdAt" >= ${from}::timestamp) AS "inRange"
        FROM "ProblemSubmission" s
        WHERE s."userId" = ANY(${userIds}::text[])
          AND s."createdAt" <= ${end}::timestamp
      ),
      totals AS (
        SELECT r."userId", r."problemId",
               (COUNT(*) FILTER (WHERE r."inRange"))::int AS "submissions",
               (COUNT(*) FILTER (WHERE r."inRange" AND r."verdict" <> 'ACCEPTED'))::int AS "failed",
               (MIN(r."position") FILTER (WHERE r."verdict" = 'ACCEPTED'))::int AS "acceptedAtSubmission",
               MIN(r."createdAt") FILTER (WHERE r."verdict" = 'ACCEPTED') AS "firstAcceptedAt"
        FROM ranked r
        GROUP BY r."userId", r."problemId"
        HAVING COUNT(*) FILTER (WHERE r."inScope") > 0
      ),
      shown AS (
        SELECT DISTINCT ON (r."userId", r."problemId")
               r."userId", r."problemId", r."id", r."position", r."verdict", r."createdAt"
        FROM ranked r
        WHERE r."inRange"
        ORDER BY r."userId", r."problemId", (r."verdict" = 'ACCEPTED') DESC, r."createdAt" DESC, r."id" DESC
      )
      SELECT t."userId", t."problemId", t."submissions", t."failed", t."acceptedAtSubmission", t."firstAcceptedAt",
             sh."id" AS "codeSubmissionId", sh."position"::int AS "codeOrdinal",
             sh."verdict"::text AS "codeVerdict", sh."createdAt" AS "codeCreatedAt",
             CASE WHEN g."solutionViewedAt" <= ${end}::timestamp THEN g."solutionViewedAt" END AS "solutionViewedAt",
             CASE WHEN g."firstSolvedAt" <= ${end}::timestamp THEN g."firstSolvedAt" END AS "firstSolvedAt",
             g."activeSecondsAtFirstSolve"
      FROM totals t
      LEFT JOIN shown sh ON sh."userId" = t."userId" AND sh."problemId" = t."problemId"
      LEFT JOIN "ProblemProgress" g ON g."userId" = t."userId" AND g."problemId" = t."problemId"
      ORDER BY t."userId", t."problemId"`);
  }

  /**
   * Per member and problem whose latest activity is in the scope and not after
   * `until`: the active time, whether that activity is in the range, and
   * whether the problem was first opened before the scope started.
   */
  private activeStats(
    userIds: string[],
    scopeStart: Date | null,
    rangeStart: Date | null,
    until: Date,
  ): Promise<ActiveStat[]> {
    const scope = utcText(scopeStart);
    const from = utcText(rangeStart);
    return this.prisma.$queryRaw<ActiveStat[]>(Prisma.sql`
      SELECT g."userId", g."problemId", g."activeSeconds",
             (${from}::timestamp IS NULL OR g."lastActiveAt" >= ${from}::timestamp) AS "inRange",
             (${scope}::timestamp IS NOT NULL AND g."firstOpenedAt" < ${scope}::timestamp) AS "openedBefore"
      FROM "ProblemProgress" g
      WHERE g."userId" = ANY(${userIds}::text[])
        AND g."activeSeconds" > 0
        AND g."lastActiveAt" <= ${utcText(until)}::timestamp
        AND (${scope}::timestamp IS NULL OR g."lastActiveAt" >= ${scope}::timestamp)
      ORDER BY g."userId", g."problemId"`);
  }
}
