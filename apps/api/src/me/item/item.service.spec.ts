import { Test } from '@nestjs/testing';
import { Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { ItemService } from './item.service';
import { PrismaService } from '../../common/prisma/prisma.service';

const makePrismaMock = () => ({
  weeklyPlanItem: { findUnique: jest.fn() },
  problem: { findMany: jest.fn().mockResolvedValue([]) },
  problemProgress: { findMany: jest.fn().mockResolvedValue([]) },
  $queryRaw: jest.fn().mockResolvedValue([]),
});

const currentItem = (o: Record<string, unknown> = {}) => ({
  id: 'i1',
  weeklyPlanId: 'plan-new',
  order: 1,
  outcome: 'PENDING',
  reflection: null,
  completedAt: null,
  scheduledAt: null,
  scheduledMinutes: null,
  weeklyPlan: {
    userId: 'user-1',
    weekStart: new Date('2026-04-13T00:00:00Z'),
    weekEnd: new Date('2026-04-19T23:59:59Z'),
  },
  libraryItem: {
    id: 'lib-1', title: 'Two Sum', description: null, url: 'https://leetcode.com/problems/two-sum/',
    format: 'PROBLEM', estimatedMinutes: 20, topics: [],
  },
  carriedFrom: null,
  ...o,
});
const NOW = new Date('2026-04-15T12:00:00Z');

describe('ItemService', () => {
  let service: ItemService;
  let prisma: ReturnType<typeof makePrismaMock>;

  beforeEach(async () => {
    prisma = makePrismaMock();
    const mod = await Test.createTestingModule({
      providers: [ItemService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = mod.get(ItemService);
  });

  it('throws NotFoundException when item does not exist', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(null);
    await expect(service.getItem('missing', 'user-1')).rejects.toThrow(NotFoundException);
  });

  it('throws ForbiddenException when caller does not own the plan', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue({
      id: 'i1',
      weeklyPlan: { userId: 'someone-else' },
      libraryItem: { topics: [] },
      carriedFrom: null,
    });
    await expect(service.getItem('i1', 'user-1')).rejects.toThrow(ForbiddenException);
  });

  it('returns item + carriedFrom when present', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue({
      id: 'i1',
      weeklyPlanId: 'plan-new',
      order: 1,
      outcome: 'PENDING',
      reflection: null,
      completedAt: null,
      scheduledAt: null,
      scheduledMinutes: null,
      weeklyPlan: {
        userId: 'user-1',
        weekStart: new Date('2026-04-13T00:00:00Z'),
        weekEnd: new Date('2026-04-19T23:59:59Z'),
      },
      libraryItem: {
        id: 'lib-1',
        title: 'DP intro',
        description: 'Dynamic programming fundamentals',
        url: 'https://x',
        format: 'PROBLEM',
        estimatedMinutes: 45,
        topics: [
          {
            isPrimary: true,
            topic: { id: 't-dp', slug: 'dp', label: 'Dynamic Programming' },
          },
        ],
      },
      carriedFrom: {
        outcome: 'STUCK',
        reflection: 'travei no passo base',
        completedAt: new Date('2026-04-11T12:00:00Z'),
        weeklyPlan: { weekStart: new Date('2026-04-06T00:00:00Z') },
      },
    });

    const result = await service.getItem('i1', 'user-1', new Date('2026-04-15T12:00:00Z'));
    expect(result.id).toBe('i1');
    expect(result.libraryItem.topic?.slug).toBe('dp');
    expect(result.carriedFrom?.outcome).toBe('STUCK');
    expect(result.carriedFrom?.weekStart).toBe('2026-04-06');
  });

  it('returns null carriedFrom when not present', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue({
      id: 'i1',
      weeklyPlanId: 'plan-new',
      order: 1,
      outcome: 'PENDING',
      reflection: null,
      completedAt: null,
      scheduledAt: null,
      scheduledMinutes: null,
      weeklyPlan: {
        userId: 'user-1',
        weekStart: new Date('2026-04-13T00:00:00Z'),
        weekEnd: new Date('2026-04-19T23:59:59Z'),
      },
      libraryItem: {
        id: 'lib-1',
        title: 'Fresh item',
        description: null,
        url: null,
        format: 'ARTICLE',
        estimatedMinutes: 20,
        topics: [],
      },
      carriedFrom: null,
    });

    const result = await service.getItem('i1', 'user-1', new Date('2026-04-15T12:00:00Z'));
    expect(result.carriedFrom).toBeNull();
  });

  it('throws ForbiddenException when the item belongs to a past (closed) week', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue({
      id: 'i1',
      weeklyPlanId: 'plan-old',
      order: 1,
      outcome: 'PENDING',
      reflection: null,
      completedAt: null,
      scheduledAt: null,
      scheduledMinutes: null,
      weeklyPlan: {
        userId: 'user-1',
        weekStart: new Date('2026-04-13T00:00:00Z'),
        weekEnd: new Date('2026-04-19T23:59:59Z'),
      },
      libraryItem: { id: 'lib-1', title: 'Old item', description: null, url: null, format: 'ARTICLE', estimatedMinutes: 20, topics: [] },
      carriedFrom: null,
    });
    // now is well after that week ended → blocked.
    await expect(
      service.getItem('i1', 'user-1', new Date('2026-05-30T12:00:00Z')),
    ).rejects.toThrow(ForbiddenException);
  });

  it('returns a null problem when the material has none', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(currentItem());
    const result = await service.getItem('i1', 'user-1', NOW);
    expect(result.problem).toBeNull();
    expect(prisma.problem.findMany.mock.calls[0][0].where).toEqual({ libraryItemId: { in: ['lib-1'] } });
  });

  it("returns the linked problem with the caller's own progress", async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(currentItem());
    prisma.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
    prisma.$queryRaw.mockResolvedValue([
      { problemId: 'p1', submissions: 4, acceptedAtSubmission: 3, firstAcceptedAt: new Date('2026-04-14T10:00:00Z') },
    ]);
    prisma.problemProgress.findMany.mockResolvedValue([
      { problemId: 'p1', solutionViewedAt: new Date('2026-04-14T09:00:00Z'), firstSolvedAt: new Date('2026-04-14T10:00:00Z') },
    ]);
    const result = await service.getItem('i1', 'user-1', NOW);
    expect(result.problem).toEqual({
      slug: 'two-sum', status: 'SOLVED', submissions: 4, acceptedAtSubmission: 3, solvedAfterViewingSolution: true,
    });
    // Progress is read for the caller.
    expect(prisma.problemProgress.findMany.mock.calls[0][0].where.userId).toBe('user-1');
    expect(prisma.$queryRaw.mock.calls[0][1]).toBe('user-1');
  });

  it('leaves the outcome of the item as stored, whatever the progress on the problem', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(currentItem({ outcome: 'PENDING' }));
    prisma.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
    prisma.$queryRaw.mockResolvedValue([
      { problemId: 'p1', submissions: 1, acceptedAtSubmission: 1, firstAcceptedAt: new Date('2026-04-14T10:00:00Z') },
    ]);
    const result = await service.getItem('i1', 'user-1', NOW);
    expect(result.problem?.status).toBe('SOLVED');
    expect(result.outcome).toBe('PENDING');
    expect(result.completedAt).toBeNull();
  });

  it.each([
    ['the problem lookup', (p: ReturnType<typeof makePrismaMock>) => p.problem.findMany.mockRejectedValue(new Error('lookup failed'))],
    ['the submissions query', (p: ReturnType<typeof makePrismaMock>) => {
      p.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
      p.$queryRaw.mockRejectedValue(new Error('query failed'));
    }],
  ])('still returns the item, with a null problem, when %s fails', async (_name, breakIt) => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(currentItem());
    breakIt(prisma);
    const result = await service.getItem('i1', 'user-1', NOW);
    expect(result.problem).toBeNull();
    expect(result).toMatchObject({ id: 'i1', outcome: 'PENDING', libraryItem: { id: 'lib-1', title: 'Two Sum' } });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('failed'));
    warn.mockRestore();
  });

  it('does not look up a problem for an item the caller cannot view', async () => {
    prisma.weeklyPlanItem.findUnique.mockResolvedValue(currentItem({ weeklyPlan: { userId: 'someone-else' } }));
    await expect(service.getItem('i1', 'user-1', NOW)).rejects.toThrow(ForbiddenException);
    expect(prisma.problem.findMany).not.toHaveBeenCalled();
  });
});
