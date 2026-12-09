import { NotFoundException, UnauthorizedException, type CanActivate, type ExecutionContext, type INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { PrismaService } from '../common/prisma/prisma.service';
import { UserThrottlerGuard } from '../common/throttle/user-throttler.guard';
import { batteryHash } from './battery-hash';
import {
  ACTIVITY_CLOCK_SLACK_SECONDS,
  ACTIVITY_PULSE_MAX_SECONDS,
  ACTIVITY_TOTAL_MAX_SECONDS,
  ProblemActivityService,
} from './problem-activity.service';
import { ProblemProgressService } from './problem-progress.service';
import { ProblemSubmissionsService } from './problem-submissions.service';
import { ACTIVITY_RATE_LIMIT, ProblemsController } from './problems.controller';
import { ProblemsService } from './problems.service';
import { isLocalDatabaseUrl } from './test-database';

/**
 * Runs the activity statements against a real PostgreSQL database with the
 * migrations applied. The database is named by PROBLEMS_TEST_DATABASE_URL and
 * has to be on this machine; without the variable the suite is skipped. Every
 * row it writes belongs to users and a problem it creates, whose ids start
 * with the id of the run, and it removes them when it ends.
 */
const url = process.env.PROBLEMS_TEST_DATABASE_URL ?? '';
const local = isLocalDatabaseUrl(url);
if (url !== '' && !local) throw new Error('PROBLEMS_TEST_DATABASE_URL must name a database on localhost');
const suite = local ? describe : describe.skip;

// Unique to this run: the time it started and a random part.
const RUN = `activity-test-${Date.now().toString(36)}-${Math.floor(Math.random() * 0x1000000).toString(36)}`;
const SLUG = RUN;
const PROBLEM_ID = `${RUN}-problem`;
const CASES = [{ order: 0, args: [1], expected: 1 }];
const SLACK = ACTIVITY_CLOCK_SLACK_SECONDS;

suite('problem activity against PostgreSQL', () => {
  jest.setTimeout(30_000);

  // Two clients with their own connections, as two API instances would have.
  let first: PrismaService | undefined;
  let second: PrismaService | undefined;
  // A third whose session reports times in another time zone.
  let zoned: PrismaService | undefined;
  /** The first client, once the suite has connected. */
  const db = (): PrismaService => first!;
  let activity: ProblemActivityService[];
  /** The service of one of the two clients, in turn. */
  const via = (i: number): ProblemActivityService => activity[i % 2]!;
  let submissions: ProblemSubmissionsService;
  let members = 0;

  const connect = (extra = '') =>
    new PrismaService({ datasources: { db: { url: `${url}${url.includes('?') ? '&' : '?'}connection_limit=12${extra}` } } });

  /** A new member with no progress on the problem. */
  const newMember = async () => {
    members += 1;
    const id = `${RUN}-u${members}`;
    await db().user.create({ data: { id, email: `${id}@example.com`, name: `Member ${members}` } });
    return { sub: id, role: 'MEMBER' } as any;
  };
  const rowOf = (userId: string) =>
    db().problemProgress.findUnique({ where: { userId_problemId: { userId, problemId: PROBLEM_ID } } });
  /** Moves the instant up to which the member's time was counted to `seconds` ago. */
  const countedUntil = (userId: string, secondsAgo: number) =>
    db().$executeRaw`
      UPDATE "ProblemProgress" SET "lastActiveAt" = (clock_timestamp() AT TIME ZONE 'UTC') - ${secondsAgo}::int * interval '1 second'
      WHERE "userId" = ${userId} AND "problemId" = ${PROBLEM_ID}`;
  const accept = (member: any) =>
    submissions.create(member, SLUG, {
      language: 'python', code: 'def f(x):\n    return x\n', verdict: 'ACCEPTED', passed: 1, total: 1,
      batteryHash: batteryHash(CASES), failedCase: null, elapsedMs: 3,
    } as any);
  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  /** Why each request that did not complete failed. */
  const failures = (results: PromiseSettledResult<unknown>[]) =>
    results.flatMap((r) => (r.status === 'rejected' ? [`${r.reason?.code ?? ''} ${JSON.stringify(r.reason?.meta ?? {})} ${r.reason?.message ?? r.reason}`] : []));

  beforeAll(async () => {
    first = connect();
    second = connect();
    zoned = connect('&options=-c%20TimeZone%3DAmerica/Sao_Paulo');
    activity = [new ProblemActivityService(first), new ProblemActivityService(second)];
    submissions = new ProblemSubmissionsService(first);
    await first.problem.create({
      data: {
        id: PROBLEM_ID, slug: SLUG, title: 'Activity', statement: 's', functionName: 'f', params: [],
        returnType: 'int', starterCode: 'def f(x):\n    pass', solutionCode: 'def f(x):\n    return x',
        solutionExplanation: 'e', testCases: { create: CASES },
      },
    });
  });

  // Runs whether or not the setup finished: removes the rows of this run and closes every connection.
  afterAll(async () => {
    try {
      if (!first) return;
      const mine = { startsWith: `${RUN}-` };
      // A test that ran out of time may still be writing: the removal is repeated until nothing of the run is left.
      for (let attempt = 1; ; attempt += 1) {
        try {
          await first.problemSubmission.deleteMany({ where: { problemId: PROBLEM_ID } });
          await first.problemProgress.deleteMany({ where: { problemId: PROBLEM_ID } });
          await first.problem.deleteMany({ where: { id: PROBLEM_ID } });
          await first.user.deleteMany({ where: { id: mine } });
          break;
        } catch (err) {
          if (attempt === 10) throw err;
          await sleep(500);
        }
      }
    } finally {
      await Promise.allSettled([first, second, zoned].map((client) => client?.$disconnect()));
    }
  });

  it('the first pulse creates the progress row and adds its seconds', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 30);
    const row = await rowOf(member.sub);
    expect(row).toMatchObject({ activeSeconds: 30, activeSecondsAtFirstSolve: null, firstSolvedAt: null, solutionViewedAt: null });
    expect(Math.abs(row!.lastActiveAt!.getTime() - Date.now())).toBeLessThan(5_000);
    expect(Math.abs(row!.firstOpenedAt.getTime() - Date.now())).toBeLessThan(5_000);
  });

  it('a first pulse above 60 seconds adds 60', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 5_000);
    expect((await rowOf(member.sub))!.activeSeconds).toBe(ACTIVITY_PULSE_MAX_SECONDS);
  });

  it('the first pulse on a row that was only opened adds its seconds and keeps the row', async () => {
    const member = await newMember();
    await db().problemProgress.create({
      data: { id: `${member.sub}-row`, userId: member.sub, problemId: PROBLEM_ID, firstOpenedAt: new Date('2026-12-01T10:00:00Z') },
    });
    await via(0).record(member, SLUG, 45);
    expect(await rowOf(member.sub)).toMatchObject({
      id: `${member.sub}-row`, activeSeconds: 45, firstOpenedAt: new Date('2026-12-01T10:00:00Z'),
    });
  });

  it('a pulse adds at most the time elapsed since the previous one', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 10);
    await countedUntil(member.sub, 20);
    await via(0).record(member, SLUG, 45);
    const added = (await rowOf(member.sub))!.activeSeconds - 10;
    expect(added).toBeGreaterThanOrEqual(20);
    expect(added).toBeLessThanOrEqual(20 + SLACK + 1);
  });

  it('a pulse within the elapsed time is added in full, and one above 60 seconds adds 60', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 10);
    await countedUntil(member.sub, 300);
    await via(0).record(member, SLUG, 45);
    expect((await rowOf(member.sub))!.activeSeconds).toBe(55);
    await countedUntil(member.sub, 300);
    await via(0).record(member, SLUG, 100_000);
    expect((await rowOf(member.sub))!.activeSeconds).toBe(55 + ACTIVITY_PULSE_MAX_SECONDS);
  });

  it('pulses sent one after the other add no more than the time that passed between them', async () => {
    const member = await newMember();
    const started = Date.now();
    await via(0).record(member, SLUG, 1);
    await sleep(3_200);
    await via(1).record(member, SLUG, 30);
    const elapsed = () => Math.ceil((Date.now() - started) / 1000);
    const afterWait = (await rowOf(member.sub))!.activeSeconds - 1;
    expect(afterWait).toBeGreaterThanOrEqual(3);
    expect(afterWait).toBeLessThanOrEqual(elapsed() + SLACK);
    // Sent right after, the next ones find no more than the time that passed to add.
    for (let i = 0; i < 5; i += 1) await via(i).record(member, SLUG, 30);
    const total = (await rowOf(member.sub))!.activeSeconds - 1;
    expect(total).toBeLessThanOrEqual(elapsed() + SLACK);
    expect(total).toBeLessThan(30);
  });

  it('the total stops at 24 hours', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 1);
    await db().problemProgress.update({
      where: { userId_problemId: { userId: member.sub, problemId: PROBLEM_ID } },
      data: { activeSeconds: ACTIVITY_TOTAL_MAX_SECONDS - 10 },
    });
    await countedUntil(member.sub, 300);
    await via(0).record(member, SLUG, 60);
    expect((await rowOf(member.sub))!.activeSeconds).toBe(ACTIVITY_TOTAL_MAX_SECONDS);
    await countedUntil(member.sub, 300);
    await via(0).record(member, SLUG, 60);
    const row = await rowOf(member.sub);
    expect(row!.activeSeconds).toBe(ACTIVITY_TOTAL_MAX_SECONDS);
    expect(Math.abs(row!.lastActiveAt!.getTime() - Date.now())).toBeLessThan(5_000);
  });

  it('answers 404 for a problem that does not exist and 401 for an account that does not exist', async () => {
    const member = await newMember();
    await expect(via(0).record(member, `${SLUG}-missing`, 30)).rejects.toBeInstanceOf(NotFoundException);
    await expect(via(0).record({ sub: `${RUN}-nobody`, role: 'MEMBER' } as any, SLUG, 30)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(await db().problemProgress.count({ where: { userId: { in: [member.sub, `${RUN}-nobody`] } } })).toBe(0);
  });

  it('200 pulses sent at once for a new row add one first pulse and no more than the time they took', async () => {
    const member = await newMember();
    const started = Date.now();
    const results = await Promise.allSettled(
      Array.from({ length: 200 }, (_, i) => via(i).record(member, SLUG, 60)),
    );
    const elapsed = (Date.now() - started) / 1000;
    const row = await rowOf(member.sub);
    const bound = ACTIVITY_PULSE_MAX_SECONDS + Math.ceil(elapsed) + SLACK;
    console.log(
      `[new row] 200 parallel pulses of 60 s over two clients: fulfilled=${results.filter((r) => r.status === 'fulfilled').length}, ` +
        `claimed=${200 * 60} s, took=${elapsed.toFixed(3)} s, activeSeconds=${row!.activeSeconds}, ` +
        `bound=first pulse 60 + elapsed ${Math.ceil(elapsed)} + slack ${SLACK} = ${bound}`,
    );
    expect(failures(results)).toEqual([]);
    expect(await db().problemProgress.count({ where: { userId: member.sub } })).toBe(1);
    expect(row!.activeSeconds).toBeGreaterThanOrEqual(ACTIVITY_PULSE_MAX_SECONDS);
    expect(row!.activeSeconds).toBeLessThanOrEqual(bound);
  });

  it('first pulses that arrive together for a row that does not exist all complete, round after round', async () => {
    const rejected: string[] = [];
    for (let round = 0; round < 15; round += 1) {
      const member = await newMember();
      const results = await Promise.allSettled(Array.from({ length: 24 }, (_, i) => via(i).record(member, SLUG, 60)));
      rejected.push(...failures(results));
      expect(await db().problemProgress.count({ where: { userId: member.sub } })).toBe(1);
      expect((await rowOf(member.sub))!.activeSeconds).toBeLessThanOrEqual(ACTIVITY_PULSE_MAX_SECONDS + SLACK + 1);
    }
    expect(rejected).toEqual([]);
  }, 30_000);

  it('200 pulses sent at once from two clients add no more than the time elapsed since the previous pulse', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 1);
    await countedUntil(member.sub, 10);
    const started = Date.now();
    const results = await Promise.allSettled(
      Array.from({ length: 200 }, (_, i) => via(i).record(member, SLUG, 30)),
    );
    const elapsed = (Date.now() - started) / 1000;
    const row = await rowOf(member.sub);
    const added = row!.activeSeconds - 1;
    const bound = 10 + Math.ceil(elapsed) + SLACK;
    console.log(
      `[10 s since previous pulse] 200 parallel pulses of 30 s over two clients: fulfilled=${results.filter((r) => r.status === 'fulfilled').length}, ` +
        `claimed=${200 * 30} s, took=${elapsed.toFixed(3)} s, added=${added} s, ` +
        `bound=elapsed 10 + ${Math.ceil(elapsed)} + slack ${SLACK} = ${bound}`,
    );
    expect(failures(results)).toEqual([]);
    expect(added).toBeGreaterThanOrEqual(10);
    expect(added).toBeLessThanOrEqual(bound);
    // The instant the time was counted up to is never ahead of the clock by more than the slack.
    expect(row!.lastActiveAt!.getTime() - Date.now()).toBeLessThanOrEqual(SLACK * 1000);
  });

  it('two tabs sending the same 30 seconds every round add the time of one', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 1);
    let expected = 0;
    for (let round = 0; round < 5; round += 1) {
      await countedUntil(member.sub, 30);
      expected += 30;
      await Promise.all([via(0).record(member, SLUG, 30), via(1).record(member, SLUG, 30)]);
    }
    const added = (await rowOf(member.sub))!.activeSeconds - 1;
    console.log(`[two tabs] 5 rounds of 2 simultaneous pulses of 30 s, 30 s apart: claimed=${5 * 2 * 30} s, added=${added} s, one tab=${expected} s`);
    expect(added).toBeGreaterThanOrEqual(expected);
    expect(added).toBeLessThanOrEqual(expected + 5 * (SLACK + 1));
  });

  it('the first accepted submission stores the active time up to it, once', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 42);
    const stored = await accept(member);
    const solved = await rowOf(member.sub);
    expect(solved).toMatchObject({ activeSeconds: 42, activeSecondsAtFirstSolve: 42 });
    expect(solved!.firstSolvedAt!.toISOString()).toBe(stored.createdAt);

    await countedUntil(member.sub, 300);
    await via(0).record(member, SLUG, 50);
    await accept(member);
    expect(await rowOf(member.sub)).toMatchObject({
      activeSeconds: 92, activeSecondsAtFirstSolve: 42, firstSolvedAt: solved!.firstSolvedAt,
    });
  });

  it('a first accepted submission with no pulse before it stores no time at first solve', async () => {
    // One with no progress row, one who only opened the problem.
    const noRow = await newMember();
    const opened = await newMember();
    await db().problemProgress.create({ data: { userId: opened.sub, problemId: PROBLEM_ID } });
    for (const member of [noRow, opened]) {
      const stored = await accept(member);
      const row = await rowOf(member.sub);
      expect(row).toMatchObject({ activeSeconds: 0, activeSecondsAtFirstSolve: null, lastActiveAt: null });
      expect(row!.firstSolvedAt!.toISOString()).toBe(stored.createdAt);
      // Pulses that arrive afterwards count as time, and the time at first solve stays unmeasured.
      await via(0).record(member, SLUG, 40);
      await accept(member);
      expect(await rowOf(member.sub)).toMatchObject({ activeSeconds: 40, activeSecondsAtFirstSolve: null });
    }
  });

  it('writes the times of a new row in UTC whatever the time zone of the connection', async () => {
    const client = zoned!;
    expect(await client.$queryRaw`SHOW TimeZone`).toEqual([{ TimeZone: 'America/Sao_Paulo' }]);
    const member = await newMember();
    await new ProblemActivityService(client).record(member, SLUG, 30);
    const row = (await rowOf(member.sub))!;
    const times = [row.firstOpenedAt, row.createdAt, row.lastActiveAt!, row.updatedAt].map((t) => t.getTime());
    // One instant for all four, and it is the present.
    expect(Math.max(...times) - Math.min(...times)).toBeLessThan(1_000);
    expect(Math.abs(row.lastActiveAt!.getTime() - Date.now())).toBeLessThan(5_000);

    // The first solve stored over the same connection is written the same way.
    const stored = await new ProblemSubmissionsService(client).create(member, SLUG, {
      language: 'python', code: 'def f(x):\n    return x\n', verdict: 'ACCEPTED', passed: 1, total: 1,
      batteryHash: batteryHash(CASES), failedCase: null, elapsedMs: 3,
    } as any);
    const solved = (await rowOf(member.sub))!;
    expect(solved.activeSecondsAtFirstSolve).toBe(30);
    expect(solved.firstSolvedAt!.toISOString()).toBe(stored.createdAt);
    expect(Math.abs(solved.updatedAt.getTime() - Date.now())).toBeLessThan(5_000);
    expect(Math.abs(solved.firstSolvedAt!.getTime() - Date.now())).toBeLessThan(5_000);
  });

  it('a member who solved the problem earlier keeps no time at first solve', async () => {
    const solvedAt = new Date('2026-11-01T10:30:00Z');
    const earlier = {
      problemId: PROBLEM_ID, language: 'python', code: 'x', verdict: 'ACCEPTED' as const, passedCases: 1, totalCases: 1,
      elapsedMs: 1, createdAt: solvedAt,
    };
    // One with a progress row holding the first-solved time, one whose row has none, one with no row.
    const withRow = await newMember();
    const unsynced = await newMember();
    const noRow = await newMember();
    for (const m of [withRow, unsynced, noRow]) await db().problemSubmission.create({ data: { ...earlier, userId: m.sub } });
    await db().problemProgress.create({ data: { userId: withRow.sub, problemId: PROBLEM_ID, firstSolvedAt: solvedAt } });
    await db().problemProgress.create({ data: { userId: unsynced.sub, problemId: PROBLEM_ID } });

    for (const m of [withRow, unsynced, noRow]) {
      await via(0).record(m, SLUG, 25);
      await accept(m);
      expect(await rowOf(m.sub)).toMatchObject({ activeSeconds: 25, activeSecondsAtFirstSolve: null, firstSolvedAt: solvedAt });
    }
  });

  it('accepted submissions and pulses sent at once store one time at first solve', async () => {
    const member = await newMember();
    await via(0).record(member, SLUG, 20);
    await countedUntil(member.sub, 300);
    const results = await Promise.allSettled([
      ...Array.from({ length: 4 }, () => accept(member)),
      ...Array.from({ length: 16 }, (_, i) => via(i).record(member, SLUG, 15)),
    ]);
    expect(failures(results)).toEqual([]);
    const row = await rowOf(member.sub);
    const stored = await db().problemSubmission.findMany({ where: { userId: member.sub }, select: { createdAt: true } });
    expect(stored).toHaveLength(4);
    expect(stored.map((s) => s.createdAt.getTime())).toContain(row!.firstSolvedAt!.getTime());
    expect(row!.activeSecondsAtFirstSolve).toBeGreaterThanOrEqual(20);
    expect(row!.activeSecondsAtFirstSolve!).toBeLessThanOrEqual(row!.activeSeconds);
    const again = await rowOf(member.sub);
    expect(again!.activeSecondsAtFirstSolve).toBe(row!.activeSecondsAtFirstSolve);
  });

  describe('over HTTP', () => {
    let app: INestApplication;
    let base: string;
    // The signed-in member of the next requests; stands in for the JWT guard.
    let caller: { sub: string; role: string };

    beforeAll(async () => {
      const signedIn: CanActivate = {
        canActivate(ctx: ExecutionContext) {
          ctx.switchToHttp().getRequest().user = caller;
          return true;
        },
      };
      const mod = await Test.createTestingModule({
        // The same default limit the application declares; the route sets its own.
        imports: [ThrottlerModule.forRoot([{ name: 'default', ttl: 600_000, limit: 5 }])],
        controllers: [ProblemsController],
        providers: [
          ProblemsService, ProblemSubmissionsService, ProblemProgressService, ProblemActivityService, UserThrottlerGuard,
          { provide: PrismaService, useValue: db() },
          { provide: APP_GUARD, useValue: signedIn },
        ],
      }).compile();
      app = mod.createNestApplication();
      // Listens on a free port of this machine, so requests sent at once share one server.
      await app.listen(0, '127.0.0.1');
      base = await app.getUrl();
    });

    afterAll(async () => {
      await app.close();
    });

    const pulse = (seconds: unknown) =>
      request(base).post(`/problems/${SLUG}/activity`).send({ seconds });

    it('answers 204 with no body, and the problem then carries the caller’s active seconds', async () => {
      caller = await newMember();
      const res = await pulse(30);
      expect(res.status).toBe(204);
      expect(res.text).toBe('');
      const problem = await request(base).get(`/problems/${SLUG}`);
      expect(problem.body.activeSeconds).toBe(30);
      // Another member's own time on the same problem is their own.
      caller = await newMember();
      expect((await request(base).get(`/problems/${SLUG}`)).body.activeSeconds).toBe(0);
    });

    it('answers 400 to a pulse that is not a whole number of seconds, and stores nothing', async () => {
      caller = await newMember();
      for (const seconds of [0, -3, 1.5, '30', null]) expect((await pulse(seconds)).status).toBe(400);
      expect(await rowOf(caller.sub)).toBeNull();
    });

    it('40 requests sent at once: the limit lets 6 through, and they add one first pulse', async () => {
      caller = await newMember();
      const started = Date.now();
      const statuses = (await Promise.all(Array.from({ length: 40 }, () => pulse(60)))).map((r) => r.status);
      const elapsed = (Date.now() - started) / 1000;
      const row = await rowOf(caller.sub);
      const accepted = statuses.filter((status) => status === 204).length;
      const limited = statuses.filter((status) => status === 429).length;
      const bound = ACTIVITY_PULSE_MAX_SECONDS + Math.ceil(elapsed) + SLACK;
      console.log(
        `[HTTP] 40 parallel POST /problems/:slug/activity of 60 s as one member: 204=${accepted}, 429=${limited}, ` +
          `took=${elapsed.toFixed(3)} s, activeSeconds=${row!.activeSeconds}, bound=${bound}`,
      );
      expect(accepted).toBe(ACTIVITY_RATE_LIMIT.limit);
      expect(limited).toBe(40 - ACTIVITY_RATE_LIMIT.limit);
      expect(row!.activeSeconds).toBeGreaterThanOrEqual(ACTIVITY_PULSE_MAX_SECONDS);
      expect(row!.activeSeconds).toBeLessThanOrEqual(bound);
    });
  });
});
