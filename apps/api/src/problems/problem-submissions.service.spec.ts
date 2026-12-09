import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ProblemSubmissionsService, SUBMISSION_HISTORY_LIMIT } from './problem-submissions.service';
import { PrismaService } from '../common/prisma/prisma.service';

const NOW = new Date('2026-12-09T15:00:00Z');
const member = { sub: 'm1', role: 'MEMBER' } as any;
const other = { sub: 'm2', role: 'MEMBER' } as any;
const admin = { sub: 'a1', role: 'ADMIN' } as any;

const CASES = [
  { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
  { args: [[3, 2, 4], 6], expected: [1, 2] },
  { args: [[3, 3], 6], expected: [0, 1] },
];
const CODE = 'def two_sum(nums, target):\n    return [0, 1]\n';
const accepted = { language: 'python', code: CODE, verdict: 'ACCEPTED', passed: 3, total: 3, failedCase: null, elapsedMs: 9 } as any;
const wrong = {
  ...accepted, verdict: 'WRONG_ANSWER', passed: 1,
  failedCase: { index: 1, actual: [0, 1], actualOmitted: false, error: null },
} as any;

const row = (o: any = {}) => ({
  id: 's1', userId: 'm1', language: 'python', code: CODE, verdict: 'ACCEPTED', passedCases: 3, totalCases: 3,
  failedCase: null, elapsedMs: 9, evaluatedBy: 'BROWSER', verified: false, createdAt: NOW,
  problem: { slug: 'two-sum' }, ...o,
});

describe('ProblemSubmissionsService', () => {
  let svc: ProblemSubmissionsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      problem: { findUnique: jest.fn().mockResolvedValue({ id: 'p1', testCases: CASES }) },
      problemSubmission: {
        create: jest.fn(async ({ data }: any) => row({ ...data, failedCase: data.failedCase ?? null })),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(row()),
      },
    };
    const mod = await Test.createTestingModule({
      providers: [ProblemSubmissionsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemSubmissionsService);
  });

  describe('getBattery', () => {
    it('returns every case in order, examples and battery alike', async () => {
      await expect(svc.getBattery('two-sum')).resolves.toEqual({ cases: CASES });
      const { where, select } = prisma.problem.findUnique.mock.calls[0][0];
      expect(where).toEqual({ slug: 'two-sum' });
      expect(select.testCases.where).toBeUndefined();
      expect(select.testCases.orderBy).toEqual({ order: 'asc' });
      expect(select.testCases.select).toEqual({ args: true, expected: true });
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
        passedCases: 3, totalCases: 3, failedCase: undefined, elapsedMs: 9, evaluatedBy: 'BROWSER', verified: false,
      });
      expect(dto).toEqual({
        id: 's1', language: 'python', code: CODE, verdict: 'ACCEPTED', passed: 3, total: 3, failedCase: null,
        elapsedMs: 9, evaluatedBy: 'BROWSER', verified: false, createdAt: NOW.toISOString(),
      });
    });

    it('stores the failing case with the input and expected output taken from the battery', async () => {
      const dto = await svc.create(member, 'two-sum', wrong);
      const failedCase = {
        index: 1, args: [[3, 2, 4], 6], expected: [1, 2], actual: [0, 1], actualOmitted: false, error: null,
      };
      expect(prisma.problemSubmission.create.mock.calls[0][0].data).toMatchObject({
        verdict: 'WRONG_ANSWER', passedCases: 1, totalCases: 3, failedCase,
      });
      expect(dto.failedCase).toEqual(failedCase);
    });

    it('throws 404 for an unknown slug and stores nothing', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.create(member, 'nope', accepted)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it.each([2, 4])('rejects a total of %i when the problem has 3 cases', async (total) => {
      await expect(svc.create(member, 'two-sum', { ...accepted, passed: total, total })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it('rejects a failing case index outside the battery', async () => {
      const input = { ...wrong, failedCase: { ...wrong.failedCase, index: 7 } };
      await expect(svc.create(member, 'two-sum', input)).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.problemSubmission.create).not.toHaveBeenCalled();
    });

    it('touches only the problem and submission tables', async () => {
      await svc.create(member, 'two-sum', accepted);
      expect(Object.keys(prisma)).toEqual(['problem', 'problemSubmission']);
    });
  });

  describe('list', () => {
    it('returns the caller’s submissions for the problem, newest first', async () => {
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

    it('does not expose the owner id or the problem relation', async () => {
      const dto = await svc.get(member, 'two-sum', 's1');
      expect(Object.keys(dto).sort()).toEqual([
        'code', 'createdAt', 'elapsedMs', 'evaluatedBy', 'failedCase', 'id', 'language', 'passed', 'total', 'verdict', 'verified',
      ]);
    });

    it('forbids another member', async () => {
      await expect(svc.get(other, 'two-sum', 's1')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('lets an admin read any submission', async () => {
      await expect(svc.get(admin, 'two-sum', 's1')).resolves.toMatchObject({ id: 's1' });
    });

    it('throws 404 for an unknown id', async () => {
      prisma.problemSubmission.findUnique.mockResolvedValue(null);
      await expect(svc.get(member, 'two-sum', 'nope')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws 404 when the submission belongs to another problem', async () => {
      await expect(svc.get(member, 'three-sum', 's1')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
