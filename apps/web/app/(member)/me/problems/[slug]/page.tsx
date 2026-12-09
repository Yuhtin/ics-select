'use client';

import { use } from 'react';
import { ApiErrorResponse } from '../../../../../lib/api/client';
import { useProblem } from '../../../../../lib/queries/problems';
import { BackToPlanItem } from '../../../../../components/problems/plan-item-link';
import { ProblemPageNote } from '../../../../../components/problems/problem-page-note';
import { ProblemWorkspace } from '../../../../../components/problems/problem-workspace';
import { Button } from '../../../../../components/ui/button';

export default function MeProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, isLoading, error, refetch, isFetching } = useProblem(slug);
  if (isLoading) return <ProblemPageNote role="status">Loading…</ProblemPageNote>;
  if (error instanceof ApiErrorResponse && error.status === 404) {
    return <ProblemPageNote role="alert">Problem not found.</ProblemPageNote>;
  }
  if (error || !data) {
    return (
      <ProblemPageNote role="alert">
        <p>Could not load this problem.</p>
        <Button variant="ghost" size="sm" className="mt-4" disabled={isFetching} onClick={() => refetch()}>
          Try again
        </Button>
      </ProblemPageNote>
    );
  }
  return (
    <>
      <BackToPlanItem />
      <ProblemWorkspace key={data.slug} problem={data} />
    </>
  );
}
