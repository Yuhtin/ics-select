import { sortLibraryItems } from '../library/sort';
import type { ProblemDifficulty, ProblemListItemDto, ProblemStatus, ProblemTopicDto } from '../queries/problems';

export const DIFFICULTIES: readonly ProblemDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];
export const STATUSES: readonly ProblemStatus[] = ['NOT_STARTED', 'ATTEMPTED', 'SOLVED'];

/** The filters of the problem list. Null means "any". `topic` is a topic slug. */
export interface ProblemFilters {
  topic: string | null;
  difficulty: ProblemDifficulty | null;
  status: ProblemStatus | null;
}

type Params = { get(name: string): string | null };

const oneOf = <T extends string>(allowed: readonly T[], value: string | null): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

/** Reads the filters from a query string; a value that names nothing is ignored. */
export function readProblemFilters(params: Params): ProblemFilters {
  return {
    topic: params.get('topic') || null,
    difficulty: oneOf(DIFFICULTIES, params.get('difficulty')),
    status: oneOf(STATUSES, params.get('status')),
  };
}

/** The query string that carries `filters`, without the leading `?`; empty when no filter is set. */
export function writeProblemFilters(filters: ProblemFilters): string {
  const params = new URLSearchParams();
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.difficulty) params.set('difficulty', filters.difficulty);
  if (filters.status) params.set('status', filters.status);
  return params.toString();
}

/** Every topic that some problem covers, in study sequence. */
export function topicsOf(problems: readonly ProblemListItemDto[]): ProblemTopicDto[] {
  const bySlug = new Map<string, ProblemTopicDto>();
  for (const p of problems) for (const t of p.topics) if (!bySlug.has(t.slug)) bySlug.set(t.slug, t);
  return [...bySlug.values()].sort((a, b) => a.topicOrder - b.topicOrder || a.label.localeCompare(b.label));
}

/** `filters` with a topic that no problem covers taken as no topic filter. */
export function knownFilters(filters: ProblemFilters, problems: readonly ProblemListItemDto[]): ProblemFilters {
  const known = filters.topic !== null && problems.some((p) => p.topics.some((t) => t.slug === filters.topic));
  return known ? filters : { ...filters, topic: null };
}

/**
 * The problems that match `filters`, in the learning order of the library
 * surfaces. A topic filter matches any topic the problem covers and orders
 * the list by that topic's rows.
 */
export function visibleProblems(problems: readonly ProblemListItemDto[], filters: ProblemFilters): ProblemListItemDto[] {
  const topicOrder: Record<string, number> = {};
  let focusedTopicId: string | null = null;
  for (const p of problems) {
    for (const t of p.topics) {
      topicOrder[t.slug] = t.topicOrder;
      if (t.slug === filters.topic) focusedTopicId = t.id;
    }
  }
  const matching = problems.filter(
    (p) =>
      (!filters.topic || p.topics.some((t) => t.slug === filters.topic)) &&
      (!filters.difficulty || p.difficulty === filters.difficulty) &&
      (!filters.status || p.status === filters.status),
  );
  return sortLibraryItems(matching, topicOrder, focusedTopicId);
}
