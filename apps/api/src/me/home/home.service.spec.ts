import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { HomeService } from './home.service.js';
import { PrismaService } from '../../common/prisma/prisma.service.js';

// Prisma mock that dispatches weeklyPlanItem.findMany calls by args.select.
// The home service makes two calls: (1) today's items, with
// include.libraryItem.include.topics; (2) topic-coverage items, with
// select.libraryItem.select.topics (after the M2M refactor).
const makePrismaMock = () => {
  let todayItems: any[] = [];
  let coverageItems: any[] = [];
  const findMany = jest.fn(async (args: any) => {
    if (args?.select?.libraryItem?.select?.topics) return coverageItems;
    return todayItems;
  });
  return {
    weeklyPlan: { findFirst: jest.fn() },
    weeklyPlanItem: {
      findMany,
      findFirst: jest.fn().mockResolvedValue(null),
    },
    topic: { findMany: jest.fn().mockResolvedValue([]) },
    problem: { findMany: jest.fn().mockResolvedValue([]) },
    problemProgress: { findMany: jest.fn().mockResolvedValue([]) },
    $queryRaw: jest.fn().mockResolvedValue([]),
    __setTodayItems(items: any[]) {
      todayItems = items;
    },
    __setCoverageItems(items: any[]) {
      coverageItems = items;
    },
  };
};

const PLAN = {
  id: 'plan-1',
  cycleId: 'cycle-1',
  weekStart: new Date('2026-04-13T00:00:00Z'),
  weekEnd: new Date('2026-04-19T23:59:59Z'),
};

describe('HomeService', () => {
  let service: HomeService;
  let prisma: ReturnType<typeof makePrismaMock>;

  beforeEach(async () => {
    prisma = makePrismaMock();
    const mod = await Test.createTestingModule({
      providers: [HomeService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    service = mod.get(HomeService);
  });

  it('returns null hero when no active plan', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(null);
    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.hero).toBeNull();
    expect(result.today).toEqual([]);
    expect(result.days).toEqual([]);
    expect(result.carryOverReflection).toBeNull();
    expect(result.topicCoverage).toEqual([]);
  });

  it('hero state=now when pending item is within 15 min of the current time', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    const scheduledAt = new Date('2026-04-17T19:00:00Z');
    prisma.__setTodayItems([
      {
        id: 'i1', weeklyPlanId: 'plan-1', order: 1, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt, scheduledMinutes: 45,
        libraryItem: {
          title: 'BS patterns', format: 'PROBLEM', estimatedMinutes: 45, url: 'https://leetcode.com/x',
          topic: { slug: 'dp', label: 'DP' },
        },
      },
    ]);

    const result = await service.getHome('user-1', new Date('2026-04-17T19:05:00Z'));
    expect(result.hero?.state).toBe('now');
    expect(result.today).toHaveLength(1);
  });

  it('hero state=up_next when nearest scheduled item is later today', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([
      {
        id: 'i1', weeklyPlanId: 'plan-1', order: 1, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-17T21:00:00Z'), scheduledMinutes: 45,
        libraryItem: { title: 'X', format: 'PROBLEM', estimatedMinutes: 45, url: null, topics: [] },
      },
    ]);
    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.hero?.state).toBe('up_next');
    expect((result.hero as any).minutesUntil).toBe(120);
  });

  it('hero state=running_late when pending item scheduled earlier today', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([
      {
        id: 'i1', weeklyPlanId: 'plan-1', order: 1, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-17T19:00:00Z'), scheduledMinutes: 45,
        libraryItem: { title: 'X', format: 'PROBLEM', estimatedMinutes: 45, url: null, topics: [] },
      },
    ]);
    // Session 19:00 + 45min = ends 19:45. Now = 20:00 → 15 min past end.
    const result = await service.getHome('user-1', new Date('2026-04-17T20:00:00Z'));
    expect(result.hero?.state).toBe('running_late');
    expect((result.hero as any).minutesLate).toBe(15);
  });

  it('groups days chronologically and keeps done items in today', async () => {
    const mockItems = [
      {
        id: 'done', weeklyPlanId: 'plan-1', order: 1, outcome: 'DONE_EASY',
        reflection: null, completedAt: new Date(), carriedFromItemId: null,
        scheduledAt: new Date('2026-04-17T13:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Morning study', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'pending-today', weeklyPlanId: 'plan-1', order: 2, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-17T20:00:00Z'), scheduledMinutes: 45,
        libraryItem: { title: 'Evening study', format: 'PROBLEM', estimatedMinutes: 45, url: null, topics: [] },
      },
      {
        id: 'tomorrow', weeklyPlanId: 'plan-1', order: 3, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-18T09:00:00Z'), scheduledMinutes: 45,
        libraryItem: { title: 'Next-day', format: 'ARTICLE', estimatedMinutes: 45, url: null, topics: [] },
      },
    ];
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems(mockItems);

    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.today.map((i) => i.id)).toEqual(['done', 'pending-today']);
    expect(result.days).toHaveLength(1);
    expect(result.days[0]?.items[0]?.id).toBe('tomorrow');
  });

  it('exposes overdue PENDING items in a separate `late` bucket', async () => {
    const mockItems = [
      {
        id: 'overdue-old', weeklyPlanId: 'plan-1', order: 1, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-15T19:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Two days ago', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'overdue-recent', weeklyPlanId: 'plan-1', order: 2, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-16T19:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Yesterday', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'pending-today', weeklyPlanId: 'plan-1', order: 3, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        scheduledAt: new Date('2026-04-17T13:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Today', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'overdue-done', weeklyPlanId: 'plan-1', order: 4, outcome: 'DONE_EASY',
        reflection: null, completedAt: new Date(), carriedFromItemId: null,
        scheduledAt: new Date('2026-04-16T20:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Done yesterday', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
    ];
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems(mockItems);

    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    // Overdue PENDING goes to `late`, sorted oldest-first; today is unchanged.
    expect(result.late.map((i) => i.id)).toEqual(['overdue-old', 'overdue-recent']);
    expect(result.today.map((i) => i.id)).toEqual(['pending-today']);
    // Completed items from prior days are dropped (historical).
    // running_late hero picks the oldest carry-over.
    expect(result.hero?.state).toBe('running_late');
    if (result.hero?.state === 'running_late') {
      expect(result.hero.item.id).toBe('overdue-old');
    }
  });

  it('keeps "today" anchored to BRT after 21:00 local (= UTC date already rolled over)', async () => {
    // 23:30 BRT on 2026-04-17 = 02:30 UTC on 2026-04-18.
    // The 09:00 BRT item for 2026-04-18 (= 12:00 UTC) must NOT appear in
    // Today — it belongs to tomorrow's bucket. Pre-fix this was the bug:
    // sameUtcDay() said yes because both Dates share the UTC date 2026-04-18.
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([
      {
        id: 'tonight', weeklyPlanId: 'plan-1', order: 1, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        // 22:00 BRT on 2026-04-17 = 01:00 UTC on 2026-04-18.
        scheduledAt: new Date('2026-04-18T01:00:00Z'), scheduledMinutes: 30,
        libraryItem: { title: 'Tonight', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'tomorrow-am', weeklyPlanId: 'plan-1', order: 2, outcome: 'PENDING',
        reflection: null, completedAt: null, carriedFromItemId: null,
        // 09:00 BRT on 2026-04-18 = 12:00 UTC on 2026-04-18.
        scheduledAt: new Date('2026-04-18T12:00:00Z'), scheduledMinutes: 45,
        libraryItem: { title: 'Tomorrow morning', format: 'PROBLEM', estimatedMinutes: 45, url: null, topics: [] },
      },
    ]);

    // Now = 23:30 BRT on 2026-04-17 = 02:30 UTC on 2026-04-18.
    const result = await service.getHome('user-1', new Date('2026-04-18T02:30:00Z'));
    expect(result.today.map((i) => i.id)).toEqual(['tonight']);
    expect(result.days).toHaveLength(1);
    expect(result.days[0]?.items.map((i) => i.id)).toEqual(['tomorrow-am']);
  });

  it('exposes latest DOUBTS/STUCK reflection as carryOverReflection', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([]);
    prisma.weeklyPlanItem.findFirst.mockResolvedValue({
      id: 'prior-item',
      reflection: 'Hashing com linear probing não entrou.',
      completedAt: new Date('2026-04-11T15:00:00Z'),
      libraryItem: { title: 'Hash tables deep dive' },
      weeklyPlan: { weekStart: new Date('2026-04-06T00:00:00Z') },
    });
    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.carryOverReflection).not.toBeNull();
    expect(result.carryOverReflection?.reflection).toMatch(/Hashing/);
    expect(result.carryOverReflection?.title).toBe('Hash tables deep dive');
  });

  it('computes topic coverage across member plans in the active cycle', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([]);
    prisma.topic.findMany.mockResolvedValue([
      { id: 't-dp', slug: 'dp', label: 'Dynamic Programming', order: 0 },
      { id: 't-graphs', slug: 'graphs', label: 'Graphs', order: 1 },
    ]);
    prisma.__setCoverageItems([
      { libraryItemId: 'li-dp1', completedAt: new Date('2026-04-10'), outcome: 'DONE_EASY', libraryItem: { topics: [{ topicId: 't-dp' }] } },
      { libraryItemId: 'li-dp2', completedAt: new Date('2026-04-11'), outcome: 'DONE_HARD', libraryItem: { topics: [{ topicId: 't-dp' }] } },
      { libraryItemId: 'li-dp3', completedAt: new Date('2026-04-12'), outcome: 'STUCK', libraryItem: { topics: [{ topicId: 't-dp' }] } },
      { libraryItemId: 'li-g1', completedAt: null, outcome: 'PENDING', libraryItem: { topics: [{ topicId: 't-graphs' }] } },
    ]);

    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    const dp = result.topicCoverage.find((t) => t.slug === 'dp');
    const graphs = result.topicCoverage.find((t) => t.slug === 'graphs');
    expect(dp).toEqual(
      expect.objectContaining({ itemsPlanned: 3, itemsDone: 2, order: 0 }),
    );
    expect(graphs).toEqual(
      expect.objectContaining({ itemsPlanned: 1, itemsDone: 0, order: 1 }),
    );
  });

  it('aggregates studyTime from positive outcomes with actualMinutes', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
    prisma.__setTodayItems([
      // Reported time — both counted into actual/estimated.
      {
        id: 'i1', weeklyPlanId: 'plan-1', order: 1, outcome: 'DONE_EASY',
        actualMinutes: 50, reflection: null, completedAt: null,
        carriedFromItemId: null, scheduledAt: null, scheduledMinutes: null,
        libraryItem: { title: 'A', format: 'VIDEO', estimatedMinutes: 30, url: null, topics: [] },
      },
      {
        id: 'i2', weeklyPlanId: 'plan-1', order: 2, outcome: 'DONE_HARD',
        actualMinutes: 90, reflection: null, completedAt: null,
        carriedFromItemId: null, scheduledAt: null, scheduledMinutes: null,
        libraryItem: { title: 'B', format: 'PROBLEM', estimatedMinutes: 60, url: null, topics: [] },
      },
      // "Não sei" — counts in itemsTotal but not in itemsWithTime.
      {
        id: 'i3', weeklyPlanId: 'plan-1', order: 3, outcome: 'DOUBTS',
        actualMinutes: null, reflection: null, completedAt: null,
        carriedFromItemId: null, scheduledAt: null, scheduledMinutes: null,
        libraryItem: { title: 'C', format: 'ARTICLE', estimatedMinutes: 20, url: null, topics: [] },
      },
      // STUCK — non-positive outcome, excluded entirely.
      {
        id: 'i4', weeklyPlanId: 'plan-1', order: 4, outcome: 'STUCK',
        actualMinutes: 30, reflection: null, completedAt: null,
        carriedFromItemId: null, scheduledAt: null, scheduledMinutes: null,
        libraryItem: { title: 'D', format: 'VIDEO', estimatedMinutes: 25, url: null, topics: [] },
      },
    ]);

    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.studyTime).toEqual({
      actualMinutes: 140,
      estimatedMinutes: 90,
      itemsWithTime: 2,
      itemsTotal: 3,
    });
  });

  it('returns null studyTime when there is no active plan', async () => {
    prisma.weeklyPlan.findFirst.mockResolvedValue(null);
    const result = await service.getHome('user-1', new Date('2026-04-17T19:00:00Z'));
    expect(result.studyTime).toBeNull();
  });

  describe('linked problems', () => {
    const planItem = (n: number, o: Record<string, unknown> = {}) => ({
      id: `i${n}`, weeklyPlanId: 'plan-1', order: n, outcome: 'PENDING', libraryItemId: `lib-${n}`,
      reflection: null, completedAt: null, carriedFromItemId: null,
      scheduledAt: new Date(`2026-04-17T${10 + n}:00:00Z`), scheduledMinutes: 30,
      libraryItem: { title: `Item ${n}`, format: 'PROBLEM', estimatedMinutes: 30, url: 'https://leetcode.com/x', topics: [] },
      ...o,
    });
    const NOW = new Date('2026-04-17T09:00:00Z');

    it('gives every item a null problem when no material has one', async () => {
      prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
      prisma.__setTodayItems([planItem(1), planItem(2)]);
      const result = await service.getHome('user-1', NOW);
      expect(result.today.map((i) => i.problem)).toEqual([null, null]);
      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });

    it("attaches the linked problem and the member's own progress to the items that have one", async () => {
      prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
      // The third item is the same material as the first, unscheduled.
      prisma.__setTodayItems([planItem(1), planItem(2), planItem(3, { libraryItemId: 'lib-1', scheduledAt: null })]);
      prisma.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
      prisma.$queryRaw.mockResolvedValue([{ problemId: 'p1', submissions: 2, acceptedAtSubmission: null, firstAcceptedAt: null }]);
      const result = await service.getHome('user-1', NOW);
      const attempted = { slug: 'two-sum', status: 'ATTEMPTED', submissions: 2, acceptedAtSubmission: null, solvedAfterViewingSolution: false };
      expect(result.today.map((i) => i.problem)).toEqual([attempted, null]);
      expect(result.unscheduled.map((i) => i.problem)).toEqual([attempted]);
      expect((result.hero as any).item.problem).toEqual(attempted);
      expect(prisma.problemProgress.findMany.mock.calls[0][0].where.userId).toBe('user-1');
      expect(prisma.$queryRaw.mock.calls[0][1]).toBe('user-1');
    });

    it('looks the problems up once for the whole plan', async () => {
      prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
      const items = Array.from({ length: 12 }, (_, n) => planItem(n));
      prisma.__setTodayItems(items);
      prisma.problem.findMany.mockResolvedValue(
        items.map((i, n) => ({ id: `p${n}`, slug: `problem-${n}`, libraryItemId: i.libraryItemId })),
      );
      await service.getHome('user-1', NOW);
      expect(prisma.problem.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.problemProgress.findMany).toHaveBeenCalledTimes(1);
    });

    it('keeps the outcome of an item whose problem is solved', async () => {
      prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
      prisma.__setTodayItems([planItem(1)]);
      prisma.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
      prisma.$queryRaw.mockResolvedValue([
        { problemId: 'p1', submissions: 1, acceptedAtSubmission: 1, firstAcceptedAt: new Date('2026-04-16T10:00:00Z') },
      ]);
      const result = await service.getHome('user-1', NOW);
      expect(result.today[0]).toMatchObject({ outcome: 'PENDING', problem: { status: 'SOLVED' } });
    });

    it.each([
      ['the problem lookup', (p: ReturnType<typeof makePrismaMock>) => p.problem.findMany.mockRejectedValue(new Error('lookup failed'))],
      ['the submissions query', (p: ReturnType<typeof makePrismaMock>) => {
        p.problem.findMany.mockResolvedValue([{ id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' }]);
        p.$queryRaw.mockRejectedValue(new Error('query failed'));
      }],
    ])('still answers, with null problems, when %s fails', async (_name, breakIt) => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
      prisma.weeklyPlan.findFirst.mockResolvedValue(PLAN);
      prisma.__setTodayItems([planItem(1), planItem(2)]);
      breakIt(prisma);
      const result = await service.getHome('user-1', NOW);
      expect(result.today.map((i) => i.id)).toEqual(['i1', 'i2']);
      expect(result.today.map((i) => i.problem)).toEqual([null, null]);
      expect(result.hero).toMatchObject({ state: 'up_next', item: { id: 'i1', problem: null } });
      expect(result.streak).toBeDefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('failed'));
      warn.mockRestore();
    });

    it('asks for no problem when there is no plan', async () => {
      prisma.weeklyPlan.findFirst.mockResolvedValue(null);
      await service.getHome('user-1', NOW);
      expect(prisma.problem.findMany).not.toHaveBeenCalled();
    });
  });
});
