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
  /** Progressive hints, in the order they are meant to be read. */
  hints: string[];
  comparison: ComparisonMode;
  /** Rules enforced on the member's code besides the output, or null. */
  constraints: ProblemConstraints | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  sourceUrl: string | null;
  examples: { args: JsonValue[]; expected: JsonValue }[];
  /** Seconds the caller has spent active on the problem. */
  activeSeconds: number;
}

// The problem page needs the statement, the signature, the hints, the example
// cases and the caller's own active time; the query selects exactly that.
const select = (userId: string) => ({
  slug: true,
  title: true,
  statement: true,
  functionName: true,
  params: true,
  returnType: true,
  starterCode: true,
  hints: true,
  comparison: true,
  constraints: true,
  libraryItem: { select: { url: true, difficulty: true } },
  testCases: {
    where: { isExample: true },
    orderBy: { order: 'asc' as const },
    select: { args: true, expected: true },
  },
  progress: { where: { userId }, select: { activeSeconds: true } },
});

/** Where the member stands on a problem, from their own submissions. */
export type ProblemStatus = 'SOLVED' | 'ATTEMPTED' | 'NOT_STARTED';

export interface ProblemTopicDto {
  id: string;
  slug: string;
  label: string;
  isPrimary: boolean;
  /** Position of the problem within this topic, or null when none is set. */
  order: number | null;
  /** Position of the topic in the study sequence. */
  topicOrder: number;
}

export interface ProblemListItemDto {
  slug: string;
  title: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  /** Topics of the linked library item, the primary one first; empty when the problem has no item. */
  topics: ProblemTopicDto[];
  status: ProblemStatus;
}

// A row of the list shows the title, the difficulty and the topics.
const LIST_SELECT = {
  id: true,
  slug: true,
  title: true,
  libraryItem: {
    select: {
      difficulty: true,
      topics: {
        select: {
          isPrimary: true,
          order: true,
          topic: { select: { id: true, slug: true, label: true, order: true } },
        },
      },
    },
  },
};

/** The stored hints as a list of non-empty texts; anything else in the column is left out. */
function toHints(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((hint): hint is string => typeof hint === 'string' && hint.trim() !== '');
}

@Injectable()
export class ProblemsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Every problem, with the status of `userId` on each. */
  async list(userId: string): Promise<ProblemListItemDto[]> {
    const [problems, verdicts] = await Promise.all([
      this.prisma.problem.findMany({ select: LIST_SELECT, orderBy: { title: 'asc' } }),
      // One row per (problem, verdict) the member has ever received.
      this.prisma.problemSubmission.groupBy({ by: ['problemId', 'verdict'], where: { userId } }),
    ]);
    const status = new Map<string, ProblemStatus>();
    for (const v of verdicts) {
      if (v.verdict === 'ACCEPTED') status.set(v.problemId, 'SOLVED');
      else if (!status.has(v.problemId)) status.set(v.problemId, 'ATTEMPTED');
    }
    return problems.map((p) => ({
      slug: p.slug,
      title: p.title,
      difficulty: p.libraryItem?.difficulty ?? null,
      topics: (p.libraryItem?.topics ?? [])
        .map((t) => ({
          id: t.topic.id,
          slug: t.topic.slug,
          label: t.topic.label,
          isPrimary: t.isPrimary,
          order: t.order,
          topicOrder: t.topic.order,
        }))
        .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.topicOrder - b.topicOrder || a.label.localeCompare(b.label)),
      status: status.get(p.id) ?? 'NOT_STARTED',
    }));
  }

  /** The problem as its page shows it, with the active time of `userId` on it. */
  async getBySlug(slug: string, userId: string): Promise<ProblemDto> {
    const p = await this.prisma.problem.findUnique({ where: { slug }, select: select(userId) });
    if (!p) throw new NotFoundException('problem not found');
    return {
      slug: p.slug,
      title: p.title,
      statement: p.statement,
      language: 'python',
      functionName: p.functionName,
      params: p.params as unknown as ProblemParam[],
      returnType: p.returnType,
      // Trailing blank lines are not part of the template the editor opens with.
      starterCode: p.starterCode.trimEnd(),
      hints: toHints(p.hints),
      comparison: p.comparison,
      constraints: parseProblemConstraints(p.constraints),
      difficulty: p.libraryItem?.difficulty ?? null,
      sourceUrl: p.libraryItem?.url ?? null,
      examples: p.testCases.map((c) => ({ args: c.args as JsonValue[], expected: c.expected as JsonValue })),
      activeSeconds: p.progress[0]?.activeSeconds ?? 0,
    };
  }
}
