import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { BATTERY_HASH_PATTERN, BATTERY_MISMATCH_CODE, SUBMISSION_CASE_DISPLAY_BOUNDS } from '@ics-select/shared';
import { batteryHash } from './battery-hash';
import {
  ProblemSubmissionsService,
  SUBMISSION_DAILY_LIMIT,
  SUBMISSION_HISTORY_LIMIT,
} from './problem-submissions.service';
import { PrismaService } from '../common/prisma/prisma.service';
import { RATE_LIMITED_CODE } from '../common/throttle/user-throttler.guard';

const NOW = new Date('2026-12-09T15:00:00Z');
const member = { sub: 'm1', role: 'MEMBER' } as any;
const other = { sub: 'm2', role: 'MEMBER' } as any;
const admin = { sub: 'a1', role: 'ADMIN' } as any;

// Rows as the database returns them; `order` need not be contiguous.
const C0 = { order: 0, args: [[2, 7, 11, 15], 9], expected: [0, 1] };
const C1 = { order: 1, args: [[3, 2, 4], 6], expected: [1, 2] };
const C2 = { order: 4, args: [[3, 3], 6], expected: [0, 1] };
const CASES = [C0, C1, C2];
const HASH = batteryHash(CASES);
const shown = CASES.map(({ args, expected }) => ({ args, expected }));
const CODE = 'def two_sum(nums, target):\n    return [0, 1]\n';
const accepted = { language: 'python', code: CODE, verdict: 'ACCEPTED', passed: 3, total: 3, batteryHash: HASH, failedCase: null, elapsedMs: 9 } as any;
const reported = { index: 1, actual: [0, 1], actualOmitted: false, error: null };
const wrong = { ...accepted, verdict: 'WRONG_ANSWER', passed: 1, failedCase: reported } as any;

const row = (o: any = {}) => ({
  id: 's1', userId: 'm1', problemId: 'p1', language: 'python', code: CODE, verdict: 'ACCEPTED', passedCases: 3,
  totalCases: 3, failedCase: null, batteryHash: HASH, elapsedMs: 9, evaluatedBy: 'BROWSER', verified: false, createdAt: NOW,
  problem: { slug: 'two-sum' }, ...o,
});
const failedRow = (o: any = {}) => row({ verdict: 'WRONG_ANSWER', passedCases: 1, failedCase: reported, ...o });

describe('ProblemSubmissionsService', () => {
  let svc: ProblemSubmissionsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      problem: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', testCases: CASES }) },
      problemTestCase: { findMany: jest.fn().mockResolvedValue(CASES) },
      problemSubmission: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(async ({ data }: any) => row({ ...data, failedCase: data.failedCase ?? null })),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(row()),
        // The member's earliest accepted submission on the problem: none yet.
        findFirst: jest.fn().mockResolvedValue(null),
      },
      problemProgress: {
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      // The statement that holds the member's progress row.
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'pp1' }]),
      // The statement that records the first solve.
      $executeRaw: jest.fn().mockResolvedValue(1),
      // The callback gets the same fake, so its writes are observed like any other.
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    const mod = await Test.createTestingModule({
      providers: [ProblemSubmissionsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemSubmissionsService);
  });

  describe('getBattery', () => {
    it('returns every case in order, examples and battery alike', async () => {
      await expect(svc.getBattery('two-sum')).resolves.toEqual({ hash: HASH, cases: shown });
      const { where, select } = prisma.problem.findUnique.mock.calls[0][0];
      expect(where).toEqual({ slug: 'two-sum' });
      expect(select.testCases.where).toBeUndefined();
      expect(select.testCases.orderBy).toEqual({ order: 'asc' });
      expect(select.testCases.select).toEqual({ order: true, args: true, expected: true });
    });

    it('serves the same fingerprint on every read of the same battery', async () => {
      const first = await svc.getBattery('two-sum');
      prisma.problem.findUnique.mockResolvedValue({ id: 'p1', testCases: structuredClone(CASES) });
      const second = await svc.getBattery('two-sum');
      expect(first.hash).toMatch(BATTERY_HASH_PATTERN);
      expect(second.hash).toBe(first.hash);
    });

    it.each([
      ['an input', [{ ...C0, args: [[2, 7, 11, 15], 10] }, C1, C2]],
      ['an expected output', [C0, { ...C1, expected: [2, 1] }, C2]],
      ['an order value', [C0, C1, { ...C2, order: 5 }]],
      ['the sequence', [C1, C0, C2]],
      ['one case fewer', CASES.slice(0, 2)],
      ['one case more', [...CASES, { order: 6, args: [[1, 2], 3], expected: [0, 1] }]],
    ])('serves another fingerprint after a change in %s', async (_label, testCases) => {
      prisma.problem.findUnique.mockResolvedValue({ id: 'p1', testCases });
      expect((await svc.getBattery('two-sum')).hash).not.toBe(HASH);
    });

    it('throws 404 for an unknown slug', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.getBattery('nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('create', () => {
    it('stores an accepted submission for the caller, evaluated in the browser and unverified', async () => {
      const dto = await svc.create(member, 'two-sum', accepted);
      const { data } = prisma.problemSubmission.create.mock.calls[0][0];
      expect(data).toEqual({
        userId: 'm1', problemId: 'p1', language: 'python', code: CODE, verdict: 'ACCEPTED',
        passedCases: 3, totalCases: 3, failedCase: undefined, batteryHash: HASH, elapsedMs: 9,
        evaluatedBy: 'BROWSER', verified: false,
      });
      expect(dto).toEqual({
        id: 's1', language: 'python', code: CODE, verdict: 'ACCEPTED', passed: 3, total: 3, failedCase: null,
        elapsedMs: 9, evaluatedBy: 'BROWSER', verified: false, createdAt: NOW.toISOString(),
      });
    });

    it('always stores the caller as the owner and the result as unverified', async () => {
      await svc.create(other, 'two-sum', { ...accepted, userId: 'm1', verified: true, evaluatedBy: 'SERVER' });
      expect(prisma.problemSubmission.create.mock.calls[0][0].data).toMatchObject({
        userId: 'm2', verified: false, evaluatedBy: 'BROWSER',
      });
    });

    it('stores only the position and what the code produced for the failing case', async () => {
      await svc.create(member, 'two-sum', wrong);
      expect(prisma.problemSubmission.create.mock.calls[0][0].data).toMatchObject({
        verdict: 'WRONG_ANSWER', passedCases: 1, totalCases: 3, failedCase: reported,
      });
    });

    it('answers with the failing case joined to its input and expected output from the battery', async () => {
      const dto = await svc.create(member, 'two-sum', wrong);
      expect(dto.failedCase).toEqual({
        ...reported, args: [[3, 2, 4], 6], expected: [1, 2], caseOmitted: false, caseOmittedReason: null,
      });
    });

    it('reads the battery once to check and answer a submission', async () => {
      await svc.create(member, 'two-sum', wrong);
      expect(prisma.problem.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.problemTestCase.findMany).not.toHaveBeenCalled();
    });

    it('stores the fingerprint it computed, not the one it received', async () => {
      await svc.create(member, 'two-sum', accepted);
      expect(prisma.problemSubmission.create.mock.calls[0][0].data.batteryHash).toBe(batteryHash(CASES));
    });

    it('throws 404 for an unknown slug and stores nothing', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.create(member, 'nope', accepted)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it.each([2, 4])('rejects a total of %i when the problem has 3 cases, naming the mismatch', async (total) => {
      const attempt = svc.create(member, 'two-sum', { ...accepted, passed: total, total });
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      const error = await attempt.catch((e) => e.getResponse().error);
      expect(error).toMatchObject({ code: BATTERY_MISMATCH_CODE, details: { total: 3 } });
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it('rejects a result judged against a battery whose content has changed, with the same count', async () => {
      const edited = [C0, { ...C1, expected: [2, 1] }, C2];
      prisma.problem.findUnique.mockResolvedValue({ id: 'p1', testCases: edited });
      const attempt = svc.create(member, 'two-sum', accepted);
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      const error = await attempt.catch((e) => e.getResponse().error);
      expect(error).toMatchObject({ code: BATTERY_MISMATCH_CODE, details: { total: 3 } });
      expect(prisma.problemSubmission.count).not.toHaveBeenCalled();
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it('accepts the result once it carries the current fingerprint', async () => {
      const edited = [C0, { ...C1, expected: [2, 1] }, C2];
      prisma.problem.findUnique.mockResolvedValue({ id: 'p1', testCases: edited });
      await svc.create(member, 'two-sum', { ...accepted, batteryHash: batteryHash(edited) });
      expect(prisma.problemSubmission.create).toHaveBeenCalledTimes(1);
    });

    it('counts the caller’s submissions of the last 24 hours, across problems', async () => {
      jest.useFakeTimers().setSystemTime(NOW);
      try {
        await svc.create(member, 'two-sum', accepted);
      } finally {
        jest.useRealTimers();
      }
      expect(prisma.problemSubmission.count.mock.calls[0][0]).toEqual({
        where: { userId: 'm1', createdAt: { gte: new Date('2026-12-08T15:00:00Z') } },
      });
    });

    it('stores the submission that reaches the daily limit', async () => {
      prisma.problemSubmission.count.mockResolvedValue(SUBMISSION_DAILY_LIMIT - 1);
      await svc.create(member, 'two-sum', accepted);
      expect(prisma.problemSubmission.create).toHaveBeenCalledTimes(1);
    });

    it('answers 429 in the rate-limit envelope past the daily limit, and changes nothing stored', async () => {
      prisma.problemSubmission.count.mockResolvedValue(SUBMISSION_DAILY_LIMIT);
      const err = await svc.create(member, 'two-sum', accepted).catch((e) => e);
      expect(err).toBeInstanceOf(HttpException);
      expect(err.getStatus()).toBe(429);
      expect(err.getResponse()).toEqual({ error: { code: RATE_LIMITED_CODE, message: expect.stringContaining('500') } });
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
      expect(Object.keys(prisma.problemSubmission)).toEqual(['count', 'create', 'findMany', 'findUnique', 'findFirst']);
    });

    it('answers 401 when the caller’s account no longer exists', async () => {
      prisma.problemSubmission.create.mockRejectedValue(
        Object.assign(new Error('Foreign key constraint failed'), {
          code: 'P2003', meta: { field_name: 'ProblemSubmission_userId_fkey (index)' },
        }),
      );
      await expect(svc.create(member, 'two-sum', accepted)).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('records the first solve from the first accepted submission, inside the transaction that stores it', async () => {
      await svc.create(member, 'two-sum', accepted);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.problemProgress.createMany).toHaveBeenCalledWith({
        data: [{ userId: 'm1', problemId: 'p1' }], skipDuplicates: true,
      });
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      const [text, ...values] = prisma.$executeRaw.mock.calls[0];
      const statement = text.join('?').replace(/\s+/g, ' ').trim();
      // One statement: the submission's time and the active seconds counted so far (none for a row no
      // pulse has reached), on a row with no first-solved time.
      expect(statement).toBe(
        'UPDATE "ProblemProgress" SET "firstSolvedAt" = s."createdAt", ' +
          '"activeSecondsAtFirstSolve" = CASE WHEN "ProblemProgress"."lastActiveAt" IS NULL THEN NULL ' +
          'ELSE "ProblemProgress"."activeSeconds" END, ' +
          '"updatedAt" = (clock_timestamp() AT TIME ZONE \'UTC\') ' +
          'FROM "ProblemSubmission" s WHERE s."id" = ? AND "ProblemProgress"."userId" = ? ' +
          'AND "ProblemProgress"."problemId" = ? AND "ProblemProgress"."firstSolvedAt" IS NULL',
      );
      expect(values).toEqual(['s1', 'm1', 'p1']);
      expect(prisma.problemProgress.updateMany).not.toHaveBeenCalled();
    });

    it('a later accepted submission leaves the first-solved time and the time at first solve as they are', async () => {
      const earlier = new Date('2026-11-01T10:30:00Z');
      prisma.problemSubmission.findFirst.mockResolvedValue({ createdAt: earlier });
      await svc.create(member, 'two-sum', accepted);
      expect(prisma.problemSubmission.findFirst).toHaveBeenCalledWith({
        where: { userId: 'm1', problemId: 'p1', verdict: 'ACCEPTED' },
        orderBy: { createdAt: 'asc' },
        select: { createdAt: true },
      });
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      // A row with no first-solved time takes the earliest accepted submission's time; the time at first solve is not written.
      expect(prisma.problemProgress.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.problemProgress.updateMany).toHaveBeenCalledWith({
        where: { userId: 'm1', problemId: 'p1', firstSolvedAt: null }, data: { firstSolvedAt: earlier },
      });
    });

    it('holds the member’s progress row before storing an accepted submission', async () => {
      await svc.create(member, 'two-sum', accepted);
      const order = (fn: jest.Mock): number => fn.mock.invocationCallOrder[0]!;
      const lock = prisma.$queryRaw.mock.calls[0];
      expect(lock[0].join('?')).toBe(
        'SELECT "id" FROM "ProblemProgress" WHERE "userId" = ? AND "problemId" = ? FOR UPDATE',
      );
      expect(lock.slice(1)).toEqual(['m1', 'p1']);
      // Row created, row held, earlier accepted read, submission stored, first solve recorded.
      expect(order(prisma.problemProgress.createMany)).toBeLessThan(order(prisma.$queryRaw));
      expect(order(prisma.$queryRaw)).toBeLessThan(order(prisma.problemSubmission.findFirst));
      expect(order(prisma.problemSubmission.findFirst)).toBeLessThan(order(prisma.problemSubmission.create));
      expect(order(prisma.problemSubmission.create)).toBeLessThan(order(prisma.$executeRaw));
    });

    it('leaves the progress untouched for a submission that is not accepted', async () => {
      await svc.create(member, 'two-sum', wrong);
      expect(prisma.problemSubmission.create).toHaveBeenCalledTimes(1);
      expect(prisma.problemProgress.createMany).not.toHaveBeenCalled();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.problemProgress.updateMany).not.toHaveBeenCalled();
      expect(prisma.problemSubmission.findFirst).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
    });

    it('fails the submission when the first solve cannot be stored', async () => {
      const down = new Error('connection lost');
      prisma.$executeRaw.mockRejectedValue(down);
      await expect(svc.create(member, 'two-sum', accepted)).rejects.toBe(down);
    });

    it('lets other database errors through', async () => {
      const problemGone = Object.assign(new Error('Foreign key constraint failed'), {
        code: 'P2003', meta: { field_name: 'ProblemSubmission_problemId_fkey (index)' },
      });
      prisma.problemSubmission.create.mockRejectedValue(problemGone);
      await expect(svc.create(member, 'two-sum', accepted)).rejects.toBe(problemGone);
    });
  });

  describe('list', () => {
    it('returns the caller’s submissions for the problem, newest first, without code', async () => {
      prisma.problemSubmission.findMany.mockResolvedValue([
        row({ id: 's2', verdict: 'WRONG_ANSWER', passedCases: 1 }),
        row({ id: 's1' }),
      ]);
      const list = await svc.list(member, 'two-sum');
      const args = prisma.problemSubmission.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ userId: 'm1', problemId: 'p1' });
      expect(args.orderBy).toEqual({ createdAt: 'desc' });
      expect(args.take).toBe(SUBMISSION_HISTORY_LIMIT);
      expect(args.select.code).toBeUndefined();
      expect(list).toEqual([
        { id: 's2', language: 'python', verdict: 'WRONG_ANSWER', passed: 1, total: 3, elapsedMs: 9, createdAt: NOW.toISOString() },
        { id: 's1', language: 'python', verdict: 'ACCEPTED', passed: 3, total: 3, elapsedMs: 9, createdAt: NOW.toISOString() },
      ]);
    });

    it('forbids a member from listing another member’s submissions', async () => {
      await expect(svc.list(other, 'two-sum', 'm1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(prisma.problemSubmission.findMany).not.toHaveBeenCalled();
    });

    it('lets a member name themselves', async () => {
      await svc.list(member, 'two-sum', 'm1');
      expect(prisma.problemSubmission.findMany.mock.calls[0][0].where.userId).toBe('m1');
    });

    it('lets an admin list a member’s submissions', async () => {
      await svc.list(admin, 'two-sum', 'm1');
      expect(prisma.problemSubmission.findMany.mock.calls[0][0].where).toEqual({ userId: 'm1', problemId: 'p1' });
    });

    it('throws 404 for an unknown slug', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.list(member, 'nope')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('get', () => {
    it('returns the owner’s submission with its code', async () => {
      await expect(svc.get(member, 'two-sum', 's1')).resolves.toMatchObject({ id: 's1', code: CODE, verdict: 'ACCEPTED' });
      expect(prisma.problemSubmission.findUnique.mock.calls[0][0].where).toEqual({ id: 's1' });
    });

    it('does not expose the owner id, the problem id or the problem relation', async () => {
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(Object.keys(dto).sort()).toEqual([
        'code', 'createdAt', 'elapsedMs', 'evaluatedBy', 'failedCase', 'id', 'language', 'passed', 'total', 'verdict', 'verified',
      ]);
    });

    it('resolves the failing case from the battery when it is read', async () => {
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow());
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(dto.failedCase).toEqual({
        ...reported, args: [[3, 2, 4], 6], expected: [1, 2], caseOmitted: false, caseOmittedReason: null,
      });
      expect(prisma.problemTestCase.findMany.mock.calls[0][0]).toEqual({
        where: { problemId: 'p1' }, orderBy: { order: 'asc' }, select: { order: true, args: true, expected: true },
      });
    });

    it('does not read the battery for a submission without a failing case', async () => {
      await svc.get(member, 'two-sum', 's1');
      expect(prisma.problemTestCase.findMany).not.toHaveBeenCalled();
    });

    it('omits a case above the display bound and says so', async () => {
      const big = Array.from({ length: SUBMISSION_CASE_DISPLAY_BOUNDS.maxSize }, (_, i) => i);
      const battery = [C0, { order: 1, args: [big], expected: big }];
      prisma.problemTestCase.findMany.mockResolvedValue(battery);
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow({ batteryHash: batteryHash(battery) }));
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(dto.failedCase).toEqual({
        ...reported, args: null, expected: null, caseOmitted: true, caseOmittedReason: 'TOO_LARGE',
      });
      expect(JSON.stringify(dto).length).toBeLessThan(1_000);
    });

    it.each([
      ['the case at that position was edited', [C0, { ...C1, args: [[9, 9], 18] }, C2]],
      ['another case was edited', [{ ...C0, expected: [1, 0] }, C1, C2]],
      ['a case was inserted before it', [C0, { order: 1, args: [[1, 1], 2], expected: [0, 1] }, { ...C1, order: 2 }, C2]],
      ['the battery got shorter', [C0]],
    ])('reports the case as changed when %s', async (_label, battery) => {
      prisma.problemTestCase.findMany.mockResolvedValue(battery);
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow());
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(dto.failedCase).toEqual({
        ...reported, args: null, expected: null, caseOmitted: true, caseOmittedReason: 'CHANGED',
      });
    });

    it('reports the case as changed when the row carries no fingerprint', async () => {
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow({ batteryHash: null }));
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(dto.failedCase).toMatchObject({ args: null, expected: null, caseOmittedReason: 'CHANGED' });
    });

    it('reports the case as changed when the position is past the battery', async () => {
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow({ failedCase: { ...reported, index: 9 } }));
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(dto.failedCase).toMatchObject({ index: 9, args: null, expected: null, caseOmittedReason: 'CHANGED' });
    });

    it('answers another member with the same 404 as an unknown id', async () => {
      const asOther = await svc.get(other, 'two-sum', 's1').catch((e) => e);
      prisma.problemSubmission.findUnique.mockResolvedValue(null);
      const unknown = await svc.get(other, 'two-sum', 'nope').catch((e) => e);
      expect(asOther).toBeInstanceOf(NotFoundException);
      expect(asOther.getResponse()).toEqual(unknown.getResponse());
    });

    it('lets an admin read any submission', async () => {
      await expect(svc.get(admin, 'two-sum', 's1')).resolves.toMatchObject({ id: 's1' });
    });

    it('gives an admin the code of another member’s submission and writes nothing', async () => {
      prisma.problemSubmission.findUnique.mockResolvedValue(failedRow({ userId: 'm2' }));
      await expect(svc.get(admin, 'two-sum', 's1')).resolves.toMatchObject({ id: 's1', code: CODE, verdict: 'WRONG_ANSWER' });
      // The member's progress on the problem stays as it was: no open, no solution view, no solve.
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
      expect(prisma.problemProgress.createMany).not.toHaveBeenCalled();
      expect(prisma.problemProgress.updateMany).not.toHaveBeenCalled();
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it('throws 404 when the submission belongs to another problem', async () => {
      await expect(svc.get(member, 'three-sum', 's1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
