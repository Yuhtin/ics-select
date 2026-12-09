'use client';
import { useQuery } from '@tanstack/react-query';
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
  comparison: ComparisonMode;
  constraints?: ProblemConstraints | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  sourceUrl: string | null;
  examples: { args: JsonValue[]; expected: JsonValue }[];
};

export function useProblem(slug: string) {
  return useQuery({
    queryKey: ['problems', slug],
    queryFn: () => apiFetch<ProblemDto>(`/problems/${encodeURIComponent(slug)}`),
    enabled: !!slug,
    retry: false,
  });
}

/** `hash` identifies these cases; a Submit sends it back with its result. */
export type ProblemBatteryDto = { hash: string; cases: { args: JsonValue[]; expected: JsonValue }[] };

const path = (slug: string) => `/problems/${encodeURIComponent(slug)}`;

export const problemKeys = {
  battery: (slug: string) => ['problems', slug, 'cases'] as const,
  submissions: (slug: string) => ['problems', slug, 'submissions'] as const,
  submission: (slug: string, id: string) => ['problems', slug, 'submissions', id] as const,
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
