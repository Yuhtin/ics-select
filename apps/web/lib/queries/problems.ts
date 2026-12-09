'use client';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import type {
  ComparisonMode,
  JsonValue,
  ProblemConstraints,
  ProblemLanguage,
  ProblemParam,
  SubmissionDetail,
  SubmissionInput,
  SubmissionSummary,
} from '@ics-select/shared';
import { apiFetch } from '../api/client';

export type ProblemDto = {
  slug: string;
  title: string;
  statement: string;
  language: ProblemLanguage;
  functionName: string;
  params: ProblemParam[];
  returnType: string;
  starterCode: string;
  /** Progressive hints, in reading order. */
  hints?: string[];
  comparison: ComparisonMode;
  constraints?: ProblemConstraints | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  sourceUrl: string | null;
  examples: { args: JsonValue[]; expected: JsonValue }[];
  /** Seconds the signed-in member has spent active on the problem. */
  activeSeconds?: number;
};

export function useProblem(slug: string) {
  return useQuery({
    queryKey: problemKeys.detail(slug),
    queryFn: () => apiFetch<ProblemDto>(`/problems/${encodeURIComponent(slug)}`),
    enabled: !!slug,
    retry: false,
  });
}

export type ProblemDifficulty = 'EASY' | 'MEDIUM' | 'HARD';
/** Where the signed-in member stands on a problem. */
export type ProblemStatus = 'SOLVED' | 'ATTEMPTED' | 'NOT_STARTED';

export type ProblemTopicDto = {
  id: string;
  slug: string;
  label: string;
  isPrimary: boolean;
  /** Position of the problem within this topic, or null when none is set. */
  order: number | null;
  /** Position of the topic in the study sequence. */
  topicOrder: number;
};

/** The problem solved on the platform for a plan item's material, with the signed-in member's own progress. */
export type LinkedProblem = {
  slug: string;
  status: ProblemStatus;
  submissions: number;
  /** Position of the first accepted submission among the member's own; null while there is none. */
  acceptedAtSubmission: number | null;
  solvedAfterViewingSolution: boolean;
};

export type ProblemListItemDto = {
  slug: string;
  title: string;
  difficulty: ProblemDifficulty | null;
  topics: ProblemTopicDto[];
  status: ProblemStatus;
};

/** Every problem, with the signed-in member's status on each. */
export function useProblems() {
  return useQuery({
    queryKey: problemKeys.list,
    queryFn: () => apiFetch<ProblemListItemDto[]>('/problems'),
    retry: false,
  });
}

/** `hash` identifies these cases; a Submit sends it back with its result. */
export type ProblemBatteryDto = { hash: string; cases: { args: JsonValue[]; expected: JsonValue }[] };

const path = (slug: string) => `/problems/${encodeURIComponent(slug)}`;

export const problemKeys = {
  list: ['problem-list'] as const,
  detail: (slug: string) => ['problems', slug] as const,
  battery: (slug: string) => ['problems', slug, 'cases'] as const,
  submissions: (slug: string) => ['problems', slug, 'submissions'] as const,
  submission: (slug: string, id: string) => ['problems', slug, 'submissions', id] as const,
  progress: (slug: string) => ['problems', slug, 'progress'] as const,
};

/** Every case Submit runs: the examples followed by the rest of the battery. */
export function fetchProblemBattery(slug: string) {
  return apiFetch<ProblemBatteryDto>(`${path(slug)}/cases`);
}

export function createSubmission(slug: string, input: SubmissionInput) {
  return apiFetch<SubmissionDetail>(`${path(slug)}/submissions`, { method: 'POST', body: JSON.stringify(input) });
}

export function fetchSubmission(slug: string, id: string) {
  return apiFetch<SubmissionDetail>(`${path(slug)}/submissions/${encodeURIComponent(id)}`);
}

/** The signed-in member's submissions for the problem, newest first. */
export function useSubmissions(slug: string) {
  return useQuery({
    queryKey: problemKeys.submissions(slug),
    queryFn: () => apiFetch<SubmissionSummary[]>(`${path(slug)}/submissions`),
    enabled: !!slug,
  });
}

/** The signed-in member's own progress on a problem. */
export type ProblemProgressDto = {
  firstOpenedAt: string;
  /** When the official solution was opened before the problem was solved; null if it never was. */
  solutionViewedAt: string | null;
  /** When the first accepted submission was stored; null if there is none. */
  firstSolvedAt: string | null;
};

export type ProblemSolutionDto = { code: string; explanation: string; progress: ProblemProgressDto };

/**
 * Tells the API the member opened the problem and reads their progress on it.
 * The first open is stored once; later calls only read. Nothing is sent while
 * `enabled` is false.
 */
export function useProblemProgress(slug: string, enabled = true) {
  return useQuery({
    queryKey: problemKeys.progress(slug),
    queryFn: () => apiFetch<ProblemProgressDto>(`${path(slug)}/progress`, { method: 'POST' }),
    enabled: !!slug && enabled,
    staleTime: Infinity,
    // One request per visit: an error answer, a 429 included, is not asked for again on its own.
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

/** The official solution. For a member who has not solved the problem, the API records this view. */
export function fetchProblemSolution(slug: string) {
  return apiFetch<ProblemSolutionDto>(`${path(slug)}/solution`, { method: 'POST' });
}

/**
 * A pulse of the member's active time on the problem. `final` marks the one
 * sent as the page is left: the browser completes that request after the page
 * is gone.
 */
export function sendProblemActivity(slug: string, seconds: number, final = false) {
  return apiFetch<void>(`${path(slug)}/activity`, {
    method: 'POST',
    body: JSON.stringify({ seconds }),
    keepalive: final,
  });
}

/**
 * Adds the seconds of a delivered pulse to the loaded problem, so the page
 * shows the time the API now holds. Only that problem's own entry changes; a
 * problem that is not loaded is left alone, and its next load brings the time.
 */
export function addDeliveredActivity(queryClient: QueryClient, slug: string, seconds: number): void {
  queryClient.setQueryData<ProblemDto>(problemKeys.detail(slug), (problem) =>
    problem ? { ...problem, activeSeconds: (problem.activeSeconds ?? 0) + seconds } : problem,
  );
}
