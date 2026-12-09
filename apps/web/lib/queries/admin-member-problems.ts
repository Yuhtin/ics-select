'use client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ItemOutcome, SubmissionDetail, TopicReading, Verdict } from '@ics-select/shared';
import { apiFetch } from '../api/client';
import type { ProblemResult } from '../admin/member-problems';

export type MemberProblemsRange = 'cycle' | '7d' | 'all';

export type MemberProblemsTopicProblem = {
  slug: string;
  title: string;
  submissions: number;
  /** Whole active time when the latest activity is in the range, else 0. */
  activeSeconds: number;
  /** First opened before the cycle started. */
  includesEarlierTime: boolean;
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
  /** One of its problems was first opened before the cycle started. */
  includesEarlierTime: boolean;
  attempted: number;
  solved: number;
  firstTryPct: number | null;
  medianSolveSeconds: number | null;
  unmeasured: number;
  sawSolutionFirst: number;
  /** Always null in the 7-day range. */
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
  /** Problems worked on in the range that belong to no topic. */
  problemsWithoutTopic: number;
};

/** The "Problems" section of the admin member page, for the same cycle and range as the cockpit. */
export function useAdminMemberProblems(memberId: string, cycleId: string | null, range: MemberProblemsRange = 'cycle') {
  const params = new URLSearchParams();
  if (cycleId) params.set('cycleId', cycleId);
  params.set('range', range);
  const client = useQueryClient();
  return useQuery<MemberProblemsResponse>({
    queryKey: ['admin-member-problems', memberId, cycleId, range],
    queryFn: async () => apiFetch<MemberProblemsResponse>(`/admin/member/${memberId}/problems?${params.toString()}`),
    staleTime: 30_000,
    // While another range or cycle of the same member loads, the section shows
    // the answer it had last, also when the page around it was rendered again.
    placeholderData: () =>
      client
        .getQueryCache()
        .findAll({ queryKey: ['admin-member-problems', memberId] })
        .filter((query) => query.state.data !== undefined)
        .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)[0]?.state.data as MemberProblemsResponse | undefined,
  });
}

/** One submission of a member with its code, fetched when the admin opens it. */
export function useAdminSubmissionCode(slug: string | null, submissionId: string | null) {
  return useQuery<SubmissionDetail>({
    queryKey: ['admin-submission-code', slug, submissionId],
    queryFn: async () => apiFetch<SubmissionDetail>(`/problems/${slug}/submissions/${submissionId}`),
    enabled: slug !== null && submissionId !== null,
    staleTime: Infinity,
    // A failure is shown at once, with its own "Try again".
    retry: false,
  });
}
