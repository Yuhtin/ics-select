import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@ics-select/prisma';
import type { JwtStrategyPayload } from '../auth/strategies/jwt.strategy.js';
import { PrismaService } from '../common/prisma/prisma.service.js';

/** The most seconds one pulse adds. */
export const ACTIVITY_PULSE_MAX_SECONDS = 60;
/** The most active seconds counted for one member on one problem: 24 hours. */
export const ACTIVITY_TOTAL_MAX_SECONDS = 24 * 60 * 60;
/** Seconds a pulse may add beyond the whole seconds elapsed, so a pulse that arrives a moment early is counted in full. */
export const ACTIVITY_CLOCK_SLACK_SECONDS = 2;

/** True for the error of a raw statement whose row names a user that no longer exists. */
function isMissingUserRaw(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const { code, meta } = err as { code?: unknown; meta?: { code?: unknown } };
  return code === 'P2010' && meta?.code === '23503';
}

/**
 * The time a member spends active on a problem, counted from pulses their
 * page sends while they work on it.
 */
@Injectable()
export class ProblemActivityService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Adds a pulse of `seconds` to the caller's active time on the problem, in
   * one statement that creates the progress row when there is none.
   *
   * `lastActiveAt` is the instant up to which the member's time has been
   * counted. A pulse adds at most the time elapsed since then (plus a fixed
   * slack), at most 60 seconds, and never takes the total past 24 hours; a
   * larger value is reduced to that. The instant then moves forward by at
   * least the seconds added, so the seconds added by any number of pulses,
   * whatever their order, stay within the time that passed on the clock. The
   * first pulse of a row has no earlier instant and adds up to 60 seconds.
   *
   * Pulses for the same row run one after the other: each reads the values
   * the previous one stored. A new row gets an id of its own, so first pulses
   * that arrive together meet only on the member and problem pair, where the
   * statement turns the later ones into updates.
   *
   * Every time the statement writes is the same instant, taken from the
   * database clock in UTC, so a new row has the same times under any time
   * zone setting of the connection.
   */
  async record(user: JwtStrategyPayload, slug: string, seconds: number): Promise<void> {
    const claimed = Math.min(seconds, ACTIVITY_PULSE_MAX_SECONDS);
    // Seconds this pulse adds to an existing row `p`; EXCLUDED carries this pulse's own instant.
    const added = Prisma.sql`GREATEST(0, LEAST(
      ${claimed}::int,
      ${ACTIVITY_TOTAL_MAX_SECONDS}::int - p."activeSeconds",
      CASE
        WHEN p."lastActiveAt" IS NULL THEN ${ACTIVITY_PULSE_MAX_SECONDS}::int
        ELSE FLOOR(EXTRACT(EPOCH FROM (EXCLUDED."lastActiveAt" - p."lastActiveAt")))::int + ${ACTIVITY_CLOCK_SLACK_SECONDS}::int
      END
    ))`;
    let rows: number;
    try {
      rows = await this.prisma.$executeRaw`
        INSERT INTO "ProblemProgress" AS p
          ("id", "userId", "problemId", "activeSeconds", "firstOpenedAt", "lastActiveAt", "createdAt", "updatedAt")
        SELECT 'c' || replace(gen_random_uuid()::text, '-', ''), ${user.sub}::text, problem."id", ${claimed}::int,
          t.now, t.now, t.now, t.now
        FROM "Problem" problem, (SELECT (clock_timestamp() AT TIME ZONE 'UTC')::timestamp(3) AS now) t
        WHERE problem."slug" = ${slug}
        ON CONFLICT ("userId", "problemId") DO UPDATE SET
          "activeSeconds" = p."activeSeconds" + ${added},
          "lastActiveAt" = GREATEST(EXCLUDED."lastActiveAt", p."lastActiveAt" + ${added} * interval '1 second'),
          "updatedAt" = EXCLUDED."updatedAt"`;
    } catch (err) {
      if (isMissingUserRaw(err)) throw new UnauthorizedException('account not found');
      throw err;
    }
    if (rows === 0) throw new NotFoundException('problem not found');
  }
}
