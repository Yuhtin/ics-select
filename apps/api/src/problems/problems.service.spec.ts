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
