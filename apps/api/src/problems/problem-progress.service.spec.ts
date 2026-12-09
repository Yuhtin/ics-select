import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../common/prisma/prisma.service';
import { ProblemProgressService } from './problem-progress.service';

const OPENED = new Date('2026-12-09T15:00:00Z');
const VIEWED = new Date('2026-12-09T15:20:00Z');
const SOLVED = new Date('2026-12-09T16:00:00Z');
const member = { sub: 'm1', role: 'MEMBER' } as any;
const KEY = { userId: 'm1', problemId: 'p1' };
const SOLUTION = 'def two_sum(nums, target):\n    return [0, 1]\n';
const missingUser = () =>
  Object.assign(new Error('Foreign key constraint failed'), {
    code: 'P2003', meta: { field_name: 'ProblemProgress_userId_fkey (index)' },
  });

describe('ProblemProgressService', () => {
  let svc: ProblemProgressService;
  let prisma: any;
  // In-memory stand-in for the member's progress row and their accepted submission.
  let stored: { firstOpenedAt: Date; solutionViewedAt: Date | null; firstSolvedAt: Date | null } | null;
  // The member's earliest accepted submission on the problem, if any.
  let acceptedSubmission: { createdAt: Date } | null;

  beforeEach(async () => {
    stored = null;
    acceptedSubmission = null;
    prisma = {
      problem: {
        findUnique: jest.fn().mockResolvedValue({ id: 'p1', solutionCode: SOLUTION, solutionExplanation: 'Use um dicionário.' }),
      },
      problemSubmission: { findFirst: jest.fn(async () => acceptedSubmission) },
      problemProgress: {
        createMany: jest.fn(async () => {
          if (stored) return { count: 0 };
          stored = { firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: null };
          return { count: 1 };
        }),
        updateMany: jest.fn(async ({ where, data }: any) => {
          const matches =
            stored &&
            (!('solutionViewedAt' in where) || stored.solutionViewedAt === where.solutionViewedAt) &&
            (!('firstSolvedAt' in where) || stored.firstSolvedAt === where.firstSolvedAt);
          if (!matches) return { count: 0 };
          Object.assign(stored!, data);
          return { count: 1 };
        }),
        findUnique: jest.fn(async () => stored && { ...stored }),
        findUniqueOrThrow: jest.fn(async () => ({ ...stored! })),
      },
      // The statement that holds the member's progress row.
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'pp1' }]),
      $transaction: jest.fn(async (fn: any) => fn(prisma)),
    };
    const mod = await Test.createTestingModule({
      providers: [ProblemProgressService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemProgressService);
  });

  describe('open', () => {
    it('records the first open for the caller and returns their progress', async () => {
      await expect(svc.open(member, 'two-sum')).resolves.toEqual({
        firstOpenedAt: OPENED.toISOString(), solutionViewedAt: null, firstSolvedAt: null,
      });
      expect(prisma.problem.findUnique).toHaveBeenCalledWith({ where: { slug: 'two-sum' }, select: { id: true } });
      expect(prisma.problemProgress.createMany).toHaveBeenCalledWith({ data: [KEY], skipDuplicates: true });
      expect(prisma.problemProgress.findUnique.mock.calls[0][0].where).toEqual({ userId_problemId: KEY });
    });

    it('keeps the stored times on a later open', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: VIEWED, firstSolvedAt: SOLVED };
      await expect(svc.open(member, 'two-sum')).resolves.toEqual({
        firstOpenedAt: OPENED.toISOString(), solutionViewedAt: VIEWED.toISOString(), firstSolvedAt: SOLVED.toISOString(),
      });
      expect(prisma.problemProgress.updateMany).not.toHaveBeenCalled();
    });

    it('gives a row with no first-solved time the time of the earliest accepted submission', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: null };
      acceptedSubmission = { createdAt: SOLVED };
      await expect(svc.open(member, 'two-sum')).resolves.toEqual({
        firstOpenedAt: OPENED.toISOString(), solutionViewedAt: null, firstSolvedAt: SOLVED.toISOString(),
      });
      expect(prisma.problemSubmission.findFirst).toHaveBeenCalledWith({
        where: { ...KEY, verdict: 'ACCEPTED' }, orderBy: { createdAt: 'asc' }, select: { createdAt: true },
      });
      expect(prisma.problemProgress.updateMany).toHaveBeenCalledWith({
        where: { ...KEY, firstSolvedAt: null }, data: { firstSolvedAt: SOLVED },
      });
    });

    it('does not look for submissions once the first-solved time is stored', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: SOLVED };
      await svc.open(member, 'two-sum');
      expect(prisma.problemSubmission.findFirst).not.toHaveBeenCalled();
    });

    it('does not select the solution', async () => {
      await svc.open(member, 'two-sum');
      const { select } = prisma.problem.findUnique.mock.calls[0][0];
      expect(select.solutionCode).toBeUndefined();
      expect(select.solutionExplanation).toBeUndefined();
    });

    it('throws 404 for an unknown slug and stores nothing', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.open(member, 'nope')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.problemProgress.createMany).not.toHaveBeenCalled();
    });

    it('answers 401 when the caller’s account no longer exists', async () => {
      prisma.problemProgress.createMany.mockRejectedValue(missingUser());
      await expect(svc.open(member, 'two-sum')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('openSolution', () => {
    it('returns the solution and stores the view for a caller who has not solved the problem', async () => {
      const dto = await svc.openSolution(member, 'two-sum');
      expect(dto.code).toBe(SOLUTION);
      expect(dto.explanation).toBe('Use um dicionário.');
      expect(dto.progress.solutionViewedAt).not.toBeNull();
      expect(dto.progress.firstSolvedAt).toBeNull();
      expect(stored!.solutionViewedAt).toBeInstanceOf(Date);
      expect(prisma.problemSubmission.findFirst.mock.calls[0][0].where).toEqual({ ...KEY, verdict: 'ACCEPTED' });
      expect(prisma.problemProgress.updateMany.mock.calls[0][0].where).toEqual({
        ...KEY, solutionViewedAt: null, firstSolvedAt: null,
      });
    });

    it('holds the caller’s progress row before looking for an accepted submission', async () => {
      await svc.openSolution(member, 'two-sum');
      const order = (fn: jest.Mock): number => fn.mock.invocationCallOrder[0]!;
      const lock = prisma.$queryRaw.mock.calls[0];
      expect(lock[0].join('?')).toBe(
        'SELECT "id" FROM "ProblemProgress" WHERE "userId" = ? AND "problemId" = ? FOR UPDATE',
      );
      expect(lock.slice(1)).toEqual(['m1', 'p1']);
      // Row created, row held, accepted submission read, view written.
      expect(order(prisma.problemProgress.createMany)).toBeLessThan(order(prisma.$queryRaw));
      expect(order(prisma.$queryRaw)).toBeLessThan(order(prisma.problemSubmission.findFirst));
      expect(order(prisma.problemSubmission.findFirst)).toBeLessThan(order(prisma.problemProgress.updateMany));
    });

    it('records no view and fills the first-solved time when an accepted submission exists but the row has none', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: null };
      acceptedSubmission = { createdAt: SOLVED };
      const dto = await svc.openSolution(member, 'two-sum');
      expect(dto.code).toBe(SOLUTION);
      expect(dto.progress).toEqual({
        firstOpenedAt: OPENED.toISOString(), solutionViewedAt: null, firstSolvedAt: SOLVED.toISOString(),
      });
    });

    it('writes the view inside one transaction', async () => {
      await svc.openSolution(member, 'two-sum');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    });

    it('keeps the time of the first view on later views', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: VIEWED, firstSolvedAt: null };
      const dto = await svc.openSolution(member, 'two-sum');
      expect(dto.progress.solutionViewedAt).toBe(VIEWED.toISOString());
      expect(stored.solutionViewedAt).toBe(VIEWED);
    });

    it('stores no view for a caller with an accepted submission', async () => {
      stored = { firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: SOLVED };
      acceptedSubmission = { createdAt: SOLVED };
      const dto = await svc.openSolution(member, 'two-sum');
      expect(dto.code).toBe(SOLUTION);
      expect(dto.progress).toEqual({
        firstOpenedAt: OPENED.toISOString(), solutionViewedAt: null, firstSolvedAt: SOLVED.toISOString(),
      });
      expect(stored).toEqual({ firstOpenedAt: OPENED, solutionViewedAt: null, firstSolvedAt: SOLVED });
    });

    it('creates the progress row when the solution is the first thing the caller opens', async () => {
      await svc.openSolution(member, 'two-sum');
      expect(prisma.problemProgress.createMany).toHaveBeenCalledWith({ data: [KEY], skipDuplicates: true });
      expect(stored!.firstOpenedAt).toBe(OPENED);
    });

    it('does not return the solution when the view cannot be stored', async () => {
      const down = new Error('connection lost');
      prisma.problemProgress.updateMany.mockRejectedValue(down);
      await expect(svc.openSolution(member, 'two-sum')).rejects.toBe(down);
    });

    it('throws 404 for an unknown slug and stores nothing', async () => {
      prisma.problem.findUnique.mockResolvedValue(null);
      await expect(svc.openSolution(member, 'nope')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('answers 401 when the caller’s account no longer exists', async () => {
      prisma.problemProgress.createMany.mockRejectedValue(missingUser());
      await expect(svc.openSolution(member, 'two-sum')).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
