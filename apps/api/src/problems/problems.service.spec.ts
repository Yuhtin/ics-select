import { NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ProblemsService } from './problems.service';
import { PrismaService } from '../common/prisma/prisma.service';

const row = (o: any = {}) => ({
  slug: 'two-sum', title: 'Two Sum', statement: 'Enunciado', functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: 'def two_sum(nums, target):\n    pass\n', comparison: 'EXACT',
  constraints: null, hints: ['Primeira dica', 'Segunda dica'],
  libraryItem: { url: 'https://leetcode.com/problems/two-sum/', difficulty: 'EASY' },
  testCases: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
  ],
  // The caller's progress row on the problem: none until they open it.
  progress: [],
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
    await expect(svc.getBySlug('nope', 'm1')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.problem.findUnique.mock.calls[0][0].where).toEqual({ slug: 'nope' });
  });

  it('returns statement, signature, starter code and examples', async () => {
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toEqual({
      slug: 'two-sum', title: 'Two Sum', statement: 'Enunciado', language: 'python',
      functionName: 'two_sum',
      params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
      returnType: 'list[int]', starterCode: 'def two_sum(nums, target):\n    pass', comparison: 'EXACT',
      constraints: null, hints: ['Primeira dica', 'Segunda dica'],
      difficulty: 'EASY', sourceUrl: 'https://leetcode.com/problems/two-sum/',
      examples: [
        { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
        { args: [[3, 2, 4], 6], expected: [1, 2] },
      ],
      activeSeconds: 0,
    });
  });

  it('returns the active seconds of the caller, read from their own progress row', async () => {
    prisma.problem.findUnique.mockResolvedValue(row({ progress: [{ activeSeconds: 1085 }] }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ activeSeconds: 1085 });
    expect(prisma.problem.findUnique.mock.calls[0][0].select.progress).toEqual({
      where: { userId: 'm1' }, select: { activeSeconds: true },
    });
  });

  it.each(['ANY_ORDER_OUTER', 'ANY_ORDER_NESTED'])('carries the comparison mode %s declared by the problem', async (comparison) => {
    prisma.problem.findUnique.mockResolvedValue(row({ comparison }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ comparison });
  });

  it('queries only example cases, in order', async () => {
    await svc.getBySlug('two-sum', 'm1');
    const { select } = prisma.problem.findUnique.mock.calls[0][0];
    expect(select.testCases.where).toEqual({ isExample: true });
    expect(select.testCases.orderBy).toEqual({ order: 'asc' });
  });

  it('response carries only the documented fields', async () => {
    prisma.problem.findUnique.mockResolvedValue(
      row({ solutionCode: 'def two_sum(): ...', solutionExplanation: 'x', hints: ['h'], id: 'p1', wave: 1 }),
    );
    const dto = await svc.getBySlug('two-sum', 'm1');
    expect(Object.keys(dto).sort()).toEqual([
      'activeSeconds', 'comparison', 'constraints', 'difficulty', 'examples', 'functionName', 'hints', 'language', 'params',
      'returnType', 'slug', 'sourceUrl', 'starterCode', 'statement', 'title',
    ]);
    const { select } = prisma.problem.findUnique.mock.calls[0][0];
    expect(select.solutionCode).toBeUndefined();
    expect(select.solutionExplanation).toBeUndefined();
  });

  it('returns the hints in their stored order', async () => {
    prisma.problem.findUnique.mockResolvedValue(row({ hints: ['a', 'b', 'c'] }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ hints: ['a', 'b', 'c'] });
    expect(prisma.problem.findUnique.mock.calls[0][0].select.hints).toBe(true);
  });

  it('returns no hints when the stored value is not a list of texts', async () => {
    for (const [hints, expected] of [[null, []], ['one hint', []], [{ 0: 'a' }, []], [['a', 3, '', '  ', 'b'], ['a', 'b']]] as const) {
      prisma.problem.findUnique.mockResolvedValue(row({ hints }));
      await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ hints: expected });
    }
  });

  it('returns the starter code without trailing blank lines', async () => {
    prisma.problem.findUnique.mockResolvedValue(row({ starterCode: 'def two_sum(nums, target):\n    pass\n\n  \n\n' }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ starterCode: 'def two_sum(nums, target):\n    pass' });
  });

  it('returns the constraints the problem declares', async () => {
    const constraints = {
      forbidden: [{ kind: 'operator', names: ['Div', 'FloorDiv'], message: 'This problem does not allow the / operator.' }],
      immutableParams: ['nums'],
    };
    prisma.problem.findUnique.mockResolvedValue(row({ constraints }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ constraints });
    expect(prisma.problem.findUnique.mock.calls[0][0].select.constraints).toBe(true);
  });

  it('returns null constraints when the stored value does not have the constraints shape', async () => {
    for (const constraints of [['Div'], 'no division', { forbidden: [{ kind: 'operator', names: 'Div', message: 'x' }] }]) {
      prisma.problem.findUnique.mockResolvedValue(row({ constraints }));
      await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ constraints: null });
    }
  });

  it('a problem without a library item has null difficulty and source', async () => {
    prisma.problem.findUnique.mockResolvedValue(row({ libraryItem: null }));
    await expect(svc.getBySlug('two-sum', 'm1')).resolves.toMatchObject({ difficulty: null, sourceUrl: null });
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
