'use client';
import { useQuery } from '@tanstack/react-query';
import type { ComparisonMode, JsonValue, ProblemConstraints, ProblemLanguage, ProblemParam } from '@ics-select/shared';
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
