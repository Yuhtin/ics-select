'use client';
import { useQuery } from '@tanstack/react-query';
import type { ItemOutcome, SubmissionDetail, TopicReading, Verdict } from '@ics-select/shared';
import { apiFetch } from '../api/client';
import type { ProblemResult } from '../admin/member-problems';

export type MemberProblemsRange = 'cycle' | '7d' | 'all';

export type MemberProblemsTopicProblem = {
  slug: string;
  title: string;
  submissions: number;
  activeSeconds: number;
  activeSecondsAtFirstSolve: number | null;
  result: ProblemResult;
  /** The submission "View code" opens. */
  code: { submissionId: string; ordinal: number; verdict: Verdict; createdAt: string } | null;
};

export type MemberProblemsTopic = {
  topicId: string;
  label: string;
  selfStudyMinutes: number;
  plannedMinutes: number;
  problemSeconds: number;
  attempted: number;
  solved: number;
  firstTryPct: number | null;
  medianSolveSeconds: number | null;
  unmeasured: number;
  sawSolutionFirst: number;
  reading: TopicReading | null;
  items: Array<{ planItemId: string; title: string; minutes: number; outcome: ItemOutcome }>;
  problems: MemberProblemsTopicProblem[];
};

export type MemberProblemsResponse = {
  range: MemberProblemsRange;
  cycleId: string | null;
  hasActivity: boolean;
  /** The other members the medians are taken over; 0 means there is no comparison. */
  cohortSize: number;
  strip: {
    solved: { value: number; attempted: number; cohortMedian: number | null };
    firstTry: { pct: number | null; count: number; cohortMedianPct: number | null };
    failedSubmissions: { value: number; cohortMedian: number | null };
    medianTimeToSolve: { seconds: number | null; unmeasured: number; cohortMedianSeconds: number | null };
    sawSolutionFirst: { value: number; cohortMedian: number | null };
    hoursInvested: { selfStudyMinutes: number; problemSeconds: number; totalMinutes: number; cohortMedianMinutes: number | null };
  };
  topics: MemberProblemsTopic[];
  studiedTopicsWithoutProblems: number;
};

/** The "Problems" section of the admin member page, for the same cycle and range as the cockpit. */
export function useAdminMemberProblems(memberId: string, cycleId: string | null, range: MemberProblemsRange = 'cycle') {
  const params = new URLSearchParams();
  if (cycleId) params.set('cycleId', cycleId);
  params.set('range', range);
  return useQuery<MemberProblemsResponse>({
    queryKey: ['admin-member-problems', memberId, cycleId, range],
    queryFn: async () => apiFetch<MemberProblemsResponse>(`/admin/member/${memberId}/problems?${params.toString()}`),
    staleTime: 30_000,
  });
}

/** One submission of a member with its code, fetched when the admin opens it. */
export function useAdminSubmissionCode(slug: string | null, submissionId: string | null) {
  return useQuery<SubmissionDetail>({
    queryKey: ['admin-submission-code', slug, submissionId],
    queryFn: async () => apiFetch<SubmissionDetail>(`/problems/${slug}/submissions/${submissionId}`),
    enabled: slug !== null && submissionId !== null,
    staleTime: Infinity,
  });
}
