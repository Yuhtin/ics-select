import { orderingTopicOf, sortLibraryItems } from '../library/sort';
import {
  isAvailableProblem,
  type ProblemDifficulty,
  type ProblemListEntryDto,
  type ProblemStatus,
  type ProblemTopicDto,
} from '../queries/problems';

export const DIFFICULTIES: readonly ProblemDifficulty[] = ['EASY', 'MEDIUM', 'HARD'];
export const STATUSES: readonly ProblemStatus[] = ['NOT_STARTED', 'ATTEMPTED', 'SOLVED'];

/**
 * The filters of the problem list. Null means "any". `topic` is a topic slug.
 * `availableOnly` leaves out the problems that are not on the platform yet.
 */
export interface ProblemFilters {
  topic: string | null;
  difficulty: ProblemDifficulty | null;
  status: ProblemStatus | null;
  availableOnly: boolean;
}

// Value of the `available` parameter that also lists the problems still to come.
const AVAILABLE_OFF = '0';

type Params = { get(name: string): string | null };

const oneOf = <T extends string>(allowed: readonly T[], value: string | null): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

/** Reads the filters from a query string; a value that names nothing is ignored. */
export function readProblemFilters(params: Params): ProblemFilters {
  return {
    topic: params.get('topic') || null,
    difficulty: oneOf(DIFFICULTIES, params.get('difficulty')),
    status: oneOf(STATUSES, params.get('status')),
    availableOnly: params.get('available') !== AVAILABLE_OFF,
  };
}

/**
 * The query string that carries `filters`, without the leading `?`; empty
 * when no filter is set. Listing only the available problems is the default
 * and writes nothing.
 */
export function writeProblemFilters(filters: ProblemFilters): string {
  const params = new URLSearchParams();
  if (filters.topic) params.set('topic', filters.topic);
  if (filters.difficulty) params.set('difficulty', filters.difficulty);
  if (filters.status) params.set('status', filters.status);
  if (!filters.availableOnly) params.set('available', AVAILABLE_OFF);
  return params.toString();
}

/** The problems `filters.availableOnly` lets through: all of them, or only the ones on the platform. */
export function inScope<T extends ProblemListEntryDto>(problems: readonly T[], filters: Pick<ProblemFilters, 'availableOnly'>): T[] {
  return filters.availableOnly ? problems.filter((p) => isAvailableProblem(p)) : [...problems];
}

/** Every topic that some problem covers, in study sequence. */
export function topicsOf(problems: readonly ProblemListEntryDto[]): ProblemTopicDto[] {
  const bySlug = new Map<string, ProblemTopicDto>();
  for (const p of problems) for (const t of p.topics) if (!bySlug.has(t.slug)) bySlug.set(t.slug, t);
  return [...bySlug.values()].sort((a, b) => a.topicOrder - b.topicOrder || a.label.localeCompare(b.label));
}

/** `filters` with a topic that no listed problem covers taken as no topic filter. */
export function knownFilters(filters: ProblemFilters, problems: readonly ProblemListEntryDto[]): ProblemFilters {
  const known = filters.topic !== null && inScope(problems, filters).some((p) => p.topics.some((t) => t.slug === filters.topic));
  return known ? filters : { ...filters, topic: null };
}

/**
 * The problems that match `filters`, in the learning order of the library
 * surfaces; within a topic, the ones on the platform come first. A topic
 * filter matches any topic the problem covers and orders the list by that
 * topic's rows. A status filter matches only problems on the platform: the
 * others have no status.
 */
export function visibleProblems(problems: readonly ProblemListEntryDto[], filters: ProblemFilters): ProblemListEntryDto[] {
  const topicOrder: Record<string, number> = {};
  let focusedTopicId: string | null = null;
  for (const p of problems) {
    for (const t of p.topics) {
      topicOrder[t.slug] = t.topicOrder;
      if (t.slug === filters.topic) focusedTopicId = t.id;
    }
  }
  const matching = inScope(problems, filters).filter(
    (p) =>
      (!filters.topic || p.topics.some((t) => t.slug === filters.topic)) &&
      (!filters.difficulty || p.difficulty === filters.difficulty) &&
      (!filters.status || (isAvailableProblem(p) && p.status === filters.status)),
  );
  const topicRank = (p: ProblemListEntryDto) => {
    const row = orderingTopicOf(p, focusedTopicId);
    return row ? topicOrder[row.slug] ?? 999 : 999;
  };
  // The sort is stable: within a topic and an availability, the learning order stays.
  return sortLibraryItems(matching, topicOrder, focusedTopicId).sort(
    (a, b) => topicRank(a) - topicRank(b) || Number(!isAvailableProblem(a)) - Number(!isAvailableProblem(b)),
  );
}
