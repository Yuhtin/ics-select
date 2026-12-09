import { Injectable, NotFoundException } from '@nestjs/common';
import {
  parseProblemConstraints,
  type ComparisonMode,
  type JsonValue,
  type ProblemConstraints,
  type ProblemLanguage,
  type ProblemParam,
} from '@ics-select/shared';
import { PrismaService } from '../common/prisma/prisma.service.js';

export interface ProblemDto {
  slug: string;
  title: string;
  statement: string;
  language: ProblemLanguage;
  functionName: string;
  params: ProblemParam[];
  returnType: string;
  starterCode: string;
  comparison: ComparisonMode;
  /** Rules enforced on the member's code besides the output, or null. */
  constraints: ProblemConstraints | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  sourceUrl: string | null;
  examples: { args: JsonValue[]; expected: JsonValue }[];
}

// The problem page needs the statement, the signature and the example cases;
// the query selects exactly that.
const SELECT = {
  slug: true,
  title: true,
  statement: true,
  functionName: true,
  params: true,
  returnType: true,
  starterCode: true,
  comparison: true,
  constraints: true,
  libraryItem: { select: { url: true, difficulty: true } },
  testCases: {
    where: { isExample: true },
    orderBy: { order: 'asc' as const },
    select: { args: true, expected: true },
  },
};

@Injectable()
export class ProblemsService {
  constructor(private readonly prisma: PrismaService) {}

  async getBySlug(slug: string): Promise<ProblemDto> {
    const p = await this.prisma.problem.findUnique({ where: { slug }, select: SELECT });
    if (!p) throw new NotFoundException('problem not found');
    return {
      slug: p.slug,
      title: p.title,
      statement: p.statement,
      language: 'python',
      functionName: p.functionName,
      params: p.params as unknown as ProblemParam[],
      returnType: p.returnType,
      starterCode: p.starterCode,
      comparison: p.comparison,
      constraints: parseProblemConstraints(p.constraints),
      difficulty: p.libraryItem?.difficulty ?? null,
      sourceUrl: p.libraryItem?.url ?? null,
      examples: p.testCases.map((c) => ({ args: c.args as JsonValue[], expected: c.expected as JsonValue })),
    };
  }
}
