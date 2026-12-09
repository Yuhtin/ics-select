import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ProblemsService } from './problems.service';
import { PrismaService } from '../common/prisma/prisma.service';

const row = (o: any = {}) => ({
  slug: 'two-sum', title: 'Two Sum', statement: 'Enunciado', functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: 'def two_sum(nums, target):\n    pass\n', comparison: 'EXACT',
  constraints: null,
  libraryItem: { url: 'https://leetcode.com/problems/two-sum/', difficulty: 'EASY' },
  testCases: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
  ],
  ...o,
});

describe('ProblemsService', () => {
  let svc: ProblemsService;
  let prisma: any;

  beforeEach(async () => {
    prisma = { problem: { findUnique: jest.fn().mockResolvedValue(row()) } };
    const mod = await Test.createTestingModule({
      providers: [ProblemsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemsService);
  });

  it('throws 404 for an unknown slug', async () => {
    prisma.problem.findUnique.mockResolvedValue(null);
    await expect(svc.getBySlug('nope')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.problem.findUnique.mock.calls[0][0].where).toEqual({ slug: 'nope' });
  });

  it('returns statement, signature, starter code and examples', async () => {
    await expect(svc.getBySlug('two-sum')).resolves.toEqual({
      slug: 'two-sum', title: 'Two Sum', statement: 'Enunciado', language: 'python',
      functionName: 'two_sum',
      params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
      returnType: 'list[int]', starterCode: 'def two_sum(nums, target):\n    pass\n', comparison: 'EXACT',
      constraints: null,
      difficulty: 'EASY', sourceUrl: 'https://leetcode.com/problems/two-sum/',
      examples: [
        { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
        { args: [[3, 2, 4], 6], expected: [1, 2] },
      ],
    });
  });

  it.each(['ANY_ORDER_OUTER', 'ANY_ORDER_NESTED'])('carries the comparison mode %s declared by the problem', async (comparison) => {
    prisma.problem.findUnique.mockResolvedValue(row({ comparison }));
    await expect(svc.getBySlug('two-sum')).resolves.toMatchObject({ comparison });
  });

  it('queries only example cases, in order', async () => {
    await svc.getBySlug('two-sum');
    const { select } = prisma.problem.findUnique.mock.calls[0][0];
    expect(select.testCases.where).toEqual({ isExample: true });
    expect(select.testCases.orderBy).toEqual({ order: 'asc' });
  });

  it('response carries only the documented fields', async () => {
    prisma.problem.findUnique.mockResolvedValue(
      row({ solutionCode: 'def two_sum(): ...', solutionExplanation: 'x', hints: ['h'], id: 'p1', wave: 1 }),
    );
    const dto = await svc.getBySlug('two-sum');
    expect(Object.keys(dto).sort()).toEqual([
      'comparison', 'constraints', 'difficulty', 'examples', 'functionName', 'language', 'params',
      'returnType', 'slug', 'sourceUrl', 'starterCode', 'statement', 'title',
    ]);
    const { select } = prisma.problem.findUnique.mock.calls[0][0];
    expect(select.solutionCode).toBeUndefined();
    expect(select.solutionExplanation).toBeUndefined();
    expect(select.hints).toBeUndefined();
  });

  it('returns the constraints the problem declares', async () => {
    const constraints = {
      forbidden: [{ kind: 'operator', names: ['Div', 'FloorDiv'], message: 'This problem does not allow the / operator.' }],
      immutableParams: ['nums'],
    };
    prisma.problem.findUnique.mockResolvedValue(row({ constraints }));
    await expect(svc.getBySlug('two-sum')).resolves.toMatchObject({ constraints });
    expect(prisma.problem.findUnique.mock.calls[0][0].select.constraints).toBe(true);
  });

  it('returns null constraints when the stored value does not have the constraints shape', async () => {
    for (const constraints of [['Div'], 'no division', { forbidden: [{ kind: 'operator', names: 'Div', message: 'x' }] }]) {
      prisma.problem.findUnique.mockResolvedValue(row({ constraints }));
      await expect(svc.getBySlug('two-sum')).resolves.toMatchObject({ constraints: null });
    }
  });

  it('a problem without a library item has null difficulty and source', async () => {
    prisma.problem.findUnique.mockResolvedValue(row({ libraryItem: null }));
    await expect(svc.getBySlug('two-sum')).resolves.toMatchObject({ difficulty: null, sourceUrl: null });
  });
});

describe('ProblemsService.list', () => {
  let svc: ProblemsService;
  let prisma: any;

  const topicRow = (slug: string, topicOrder: number, isPrimary: boolean, order: number | null = null) => ({
    isPrimary, order, topic: { id: `t-${slug}`, slug, label: slug.toUpperCase(), order: topicOrder },
  });
  const listed = (id: string, slug: string, title: string, libraryItem: any) => ({ id, slug, title, libraryItem });
  const problems = [
    listed('p1', 'group-anagrams', 'Group Anagrams', {
      difficulty: 'MEDIUM',
      topics: [topicRow('string', 4, false, 7), topicRow('hash-table', 2, true, 3), topicRow('array', 1, false)],
    }),
    listed('p2', 'two-sum', 'Two Sum', { difficulty: 'EASY', topics: [topicRow('array', 1, true, 1)] }),
    listed('p3', 'unlinked', 'Unlinked', null),
  ];

  beforeEach(async () => {
    prisma = {
      problem: { findMany: jest.fn().mockResolvedValue(problems) },
      problemSubmission: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    const mod = await Test.createTestingModule({
      providers: [ProblemsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemsService);
  });

  it('lists every problem with difficulty and topics of its library item, the primary topic first', async () => {
    await expect(svc.list('m1')).resolves.toEqual([
      {
        slug: 'group-anagrams', title: 'Group Anagrams', difficulty: 'MEDIUM', status: 'NOT_STARTED',
        topics: [
          { id: 't-hash-table', slug: 'hash-table', label: 'HASH-TABLE', isPrimary: true, order: 3, topicOrder: 2 },
          { id: 't-array', slug: 'array', label: 'ARRAY', isPrimary: false, order: null, topicOrder: 1 },
          { id: 't-string', slug: 'string', label: 'STRING', isPrimary: false, order: 7, topicOrder: 4 },
        ],
      },
      {
        slug: 'two-sum', title: 'Two Sum', difficulty: 'EASY', status: 'NOT_STARTED',
        topics: [{ id: 't-array', slug: 'array', label: 'ARRAY', isPrimary: true, order: 1, topicOrder: 1 }],
      },
      { slug: 'unlinked', title: 'Unlinked', difficulty: null, status: 'NOT_STARTED', topics: [] },
    ]);
    expect(prisma.problem.findMany.mock.calls[0][0].orderBy).toEqual({ title: 'asc' });
  });

  it('derives the status from the verdicts of the member: solved with any accepted, attempted otherwise', async () => {
    prisma.problemSubmission.groupBy.mockResolvedValue([
      { problemId: 'p1', verdict: 'WRONG_ANSWER' },
      { problemId: 'p1', verdict: 'ACCEPTED' },
      { problemId: 'p2', verdict: 'RUNTIME_ERROR' },
      { problemId: 'p2', verdict: 'TIME_LIMIT_EXCEEDED' },
    ]);
    const list = await svc.list('m1');
    expect(list.map((p) => [p.slug, p.status])).toEqual([
      ['group-anagrams', 'SOLVED'], ['two-sum', 'ATTEMPTED'], ['unlinked', 'NOT_STARTED'],
    ]);
  });

  it('reads the submissions of the caller only, in one grouped query', async () => {
    await svc.list('m1');
    expect(prisma.problem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.problemSubmission.groupBy).toHaveBeenCalledTimes(1);
    expect(prisma.problemSubmission.groupBy).toHaveBeenCalledWith({ by: ['problemId', 'verdict'], where: { userId: 'm1' } });
  });

  it('selects only what a row of the list shows', async () => {
    await svc.list('m1');
    const { select } = prisma.problem.findMany.mock.calls[0][0];
    expect(Object.keys(select).sort()).toEqual(['id', 'libraryItem', 'slug', 'title']);
    expect(Object.keys(select.libraryItem.select).sort()).toEqual(['difficulty', 'topics']);
    const [dto] = await svc.list('m1');
    expect(Object.keys(dto!).sort()).toEqual(['difficulty', 'slug', 'status', 'title', 'topics']);
  });
});

describe('ProblemsService.comingSoon', () => {
  let svc: ProblemsService;
  let prisma: any;

  const topicRow = (slug: string, topicOrder: number, isPrimary: boolean, order: number | null = null) => ({
    isPrimary, order, topic: { id: `t-${slug}`, slug, label: slug.toUpperCase(), order: topicOrder },
  });
  const item = (title: string, url: string | null, o: any = {}) => ({ title, url, difficulty: 'MEDIUM', topics: [], ...o });

  beforeEach(async () => {
    prisma = {
      problem: { findMany: jest.fn() },
      problemSubmission: { groupBy: jest.fn() },
      libraryItem: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const mod = await Test.createTestingModule({
      providers: [ProblemsService, { provide: PrismaService, useValue: prisma }],
    }).compile();
    svc = mod.get(ProblemsService);
  });

  it('returns number, title without the prefix, url, difficulty and topics, ordered by that title', async () => {
    prisma.libraryItem.findMany.mockResolvedValue([
      item('LeetCode 217 — Contains Duplicate', 'https://leetcode.com/problems/contains-duplicate/', { difficulty: 'EASY' }),
      item('LeetCode 15 — 3Sum', 'https://leetcode.com/problems/3sum/', {
        topics: [topicRow('two-pointers', 3, false, 2), topicRow('array', 1, true, 15)],
      }),
      item('Binary Search drill', 'https://leetcode.com/problems/binary-search/'),
    ]);
    await expect(svc.comingSoon()).resolves.toEqual([
      {
        number: 15, title: '3Sum', url: 'https://leetcode.com/problems/3sum/', difficulty: 'MEDIUM',
        topics: [
          { id: 't-array', slug: 'array', label: 'ARRAY', isPrimary: true, order: 15, topicOrder: 1 },
          { id: 't-two-pointers', slug: 'two-pointers', label: 'TWO-POINTERS', isPrimary: false, order: 2, topicOrder: 3 },
        ],
      },
      { number: null, title: 'Binary Search drill', url: 'https://leetcode.com/problems/binary-search/', difficulty: 'MEDIUM', topics: [] },
      { number: 217, title: 'Contains Duplicate', url: 'https://leetcode.com/problems/contains-duplicate/', difficulty: 'EASY', topics: [] },
    ]);
  });

  it('reads them in one query: PROBLEM items on leetcode.com/problems/ with no linked problem', async () => {
    prisma.libraryItem.findMany.mockResolvedValue(
      Array.from({ length: 150 }, (_, i) => item(`LeetCode ${i} — P${i}`, `https://leetcode.com/problems/p-${i}/`)),
    );
    await expect(svc.comingSoon()).resolves.toHaveLength(150);
    expect(prisma.libraryItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.problem.findMany).not.toHaveBeenCalled();
    expect(prisma.problemSubmission.groupBy).not.toHaveBeenCalled();
    const { where, select } = prisma.libraryItem.findMany.mock.calls[0][0];
    expect(where).toEqual({ format: 'PROBLEM', url: { startsWith: 'https://leetcode.com/problems/' }, problem: { is: null } });
    expect(Object.keys(select).sort()).toEqual(['difficulty', 'title', 'topics', 'url']);
  });

  it('leaves out any item whose address is not a LeetCode problem page', async () => {
    prisma.libraryItem.findMany.mockResolvedValue([
      item('No url', null),
      item('Other host', 'https://leetcode.com.example.org/problems/two-sum/'),
      item('Plain http', 'http://leetcode.com/problems/two-sum/'),
      item('Not a problem page', 'https://leetcode.com/explore/'),
      item('Kept', 'https://leetcode.com/problems/3sum/'),
    ]);
    expect((await svc.comingSoon()).map((p) => p.title)).toEqual(['Kept']);
  });

  it('leaves out the premium problems of the catalog', async () => {
    prisma.libraryItem.findMany.mockResolvedValue([
      item('LeetCode 252 — Meeting Rooms', 'https://leetcode.com/problems/meeting-rooms/'),
      item('LeetCode 269 — Alien Dictionary', 'https://leetcode.com/problems/alien-dictionary/'),
      item('LeetCode 56 — Merge Intervals', 'https://leetcode.com/problems/merge-intervals/'),
    ]);
    expect((await svc.comingSoon()).map((p) => p.title)).toEqual(['Merge Intervals']);
  });
});
