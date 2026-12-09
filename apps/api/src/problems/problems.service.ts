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
import { PROBLEM_CATALOG } from './problem-catalog-data.js';
import { isLeetcodeProblemUrl, premiumUrls, splitLeetcodeTitle } from './problem-catalog.js';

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

/** A LeetCode problem of the library that has no editor on the platform yet. */
export interface ComingSoonProblemDto {
  /** Title of the library item, without its `LeetCode <number> — ` prefix. */
  title: string;
  /** LeetCode problem number, when the library title carries one. */
  number: number | null;
  /** The problem page on LeetCode. */
  url: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  /** Topics of the library item, the primary one first. */
  topics: ProblemTopicDto[];
}

// Library items that are LeetCode problems and have no problem on the platform.
const COMING_SOON_WHERE = {
  format: 'PROBLEM' as const,
  url: { startsWith: 'https://leetcode.com/problems/' },
  problem: { is: null },
};
const COMING_SOON_SELECT = {
  title: true,
  url: true,
  difficulty: true,
  topics: LIST_SELECT.libraryItem.select.topics,
};

// Problems LeetCode serves to subscribers only are not listed.
const PREMIUM_URLS = premiumUrls(PROBLEM_CATALOG);

type TopicRow = { isPrimary: boolean; order: number | null; topic: { id: string; slug: string; label: string; order: number } };

const topicsOf = (rows: readonly TopicRow[]): ProblemTopicDto[] =>
  rows
    .map((t) => ({
      id: t.topic.id,
      slug: t.topic.slug,
      label: t.topic.label,
      isPrimary: t.isPrimary,
      order: t.order,
      topicOrder: t.topic.order,
    }))
    .sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary) || a.topicOrder - b.topicOrder || a.label.localeCompare(b.label));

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

  /**
   * The LeetCode problems of the library that are not on the platform yet,
   * by title. One query, whatever the number of rows.
   */
  async comingSoon(): Promise<ComingSoonProblemDto[]> {
    const items = await this.prisma.libraryItem.findMany({ where: COMING_SOON_WHERE, select: COMING_SOON_SELECT });
    const rows: ComingSoonProblemDto[] = [];
    for (const item of items) {
      if (!isLeetcodeProblemUrl(item.url) || PREMIUM_URLS.has(item.url)) continue;
      rows.push({ ...splitLeetcodeTitle(item.title), url: item.url, difficulty: item.difficulty, topics: topicsOf(item.topics) });
    }
    return rows.sort((a, b) => a.title.localeCompare(b.title));
  }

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
