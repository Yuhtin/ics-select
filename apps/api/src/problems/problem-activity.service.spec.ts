import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@ics-select/prisma';
import {
  ACTIVITY_CLOCK_SLACK_SECONDS,
  ACTIVITY_PULSE_MAX_SECONDS,
  ACTIVITY_TOTAL_MAX_SECONDS,
  ProblemActivityService,
} from './problem-activity.service';

const member = { sub: 'm1', role: 'MEMBER' } as any;

describe('ProblemActivityService', () => {
  let prisma: { $executeRaw: jest.Mock };
  let svc: ProblemActivityService;

  /** The statement of the only call, as one query with its values in order. */
  const sent = () => {
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = prisma.$executeRaw.mock.calls[0];
    const query = Prisma.sql(strings, ...values);
    return { text: query.sql.replace(/\s+/g, ' ').trim(), values: query.values };
  };

  beforeEach(() => {
    prisma = { $executeRaw: jest.fn().mockResolvedValue(1) };
    svc = new ProblemActivityService(prisma as any);
  });

  it('keeps the limits of the ticket: 60 seconds a pulse, 24 hours in total', () => {
    expect(ACTIVITY_PULSE_MAX_SECONDS).toBe(60);
    expect(ACTIVITY_TOTAL_MAX_SECONDS).toBe(86_400);
    expect(ACTIVITY_CLOCK_SLACK_SECONDS).toBeLessThanOrEqual(2);
  });

  it('adds the pulse in a single statement that creates the row when there is none', async () => {
    await expect(svc.record(member, 'two-sum', 30)).resolves.toBeUndefined();
    const { text } = sent();
    expect(text).toMatch(/^INSERT INTO "ProblemProgress" AS p /);
    expect(text).toContain('ON CONFLICT ("userId", "problemId") DO UPDATE SET');
    // The row's own stored values are read inside the statement; nothing is read before it.
    expect(text).toContain('"activeSeconds" = p."activeSeconds" + GREATEST(0, LEAST(');
    expect(text).toContain('EXTRACT(EPOCH FROM (EXCLUDED."lastActiveAt" - p."lastActiveAt"))');
    expect(text).toContain('"lastActiveAt" = GREATEST(EXCLUDED."lastActiveAt", p."lastActiveAt" +');
    expect(text).toContain('WHERE problem."slug" = ');
  });

  it('writes every time of a new row from one instant of the database clock, in UTC', async () => {
    await svc.record(member, 'two-sum', 30);
    const { text } = sent();
    expect(text).toContain(
      '("id", "userId", "problemId", "activeSeconds", "firstOpenedAt", "lastActiveAt", "createdAt", "updatedAt")',
    );
    expect(text).toContain('t.now, t.now, t.now, t.now FROM "Problem" problem');
    expect(text).toContain("(SELECT (clock_timestamp() AT TIME ZONE 'UTC')::timestamp(3) AS now) t");
    // No time is left to a column default or to the session's own clock reading.
    expect(text).not.toMatch(/CURRENT_TIMESTAMP|now\(\)|LOCALTIMESTAMP/i);
  });

  it('gives a new row an id of its own and resolves a row that exists on the member and problem pair', async () => {
    await svc.record(member, 'two-sum', 30);
    const { text } = sent();
    expect(text).toContain("SELECT 'c' || replace(gen_random_uuid()::text, '-', ''),");
    expect(text).toContain('ON CONFLICT ("userId", "problemId") DO UPDATE SET');
  });

  it('sends the member, the slug and the seconds as values of the statement', async () => {
    await svc.record(member, 'two-sum', 30);
    const { text, values } = sent();
    expect(values.filter((v) => v === 'm1')).toHaveLength(1);
    expect(values).toContain('two-sum');
    expect(values).toContain(30);
    expect(text).not.toContain('two-sum');
    expect(text).not.toContain('m1');
  });

  it.each([
    [1, 1],
    [60, 60],
    [61, 60],
    [86_400, 60],
    [Number.MAX_SAFE_INTEGER, 60],
    [1e300, 60],
  ])('reduces a pulse of %d seconds to %d', async (seconds, claimed) => {
    await svc.record(member, 'two-sum', seconds);
    const numbers = sent().values.filter((v) => typeof v === 'number');
    // The claimed seconds: once for a new row, once per use of the amount added to an existing one.
    expect(numbers.filter((v) => v === claimed).length).toBeGreaterThanOrEqual(3);
    expect(Math.max(...(numbers as number[]))).toBe(ACTIVITY_TOTAL_MAX_SECONDS);
  });

  it('answers 404 when no problem has the slug', async () => {
    prisma.$executeRaw.mockResolvedValue(0);
    await expect(svc.record(member, 'nope', 30)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('answers 401 when the caller’s account no longer exists', async () => {
    prisma.$executeRaw.mockRejectedValue(
      Object.assign(new Error('Raw query failed'), { code: 'P2010', meta: { code: '23503', message: 'violates foreign key constraint' } }),
    );
    await expect(svc.record(member, 'two-sum', 30)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('lets other database errors through', async () => {
    const down = Object.assign(new Error('Raw query failed'), { code: 'P2010', meta: { code: '57014' } });
    prisma.$executeRaw.mockRejectedValue(down);
    await expect(svc.record(member, 'two-sum', 30)).rejects.toBe(down);
  });
});
