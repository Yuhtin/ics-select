'use client';

import { use } from 'react';
import { ApiErrorResponse } from '../../../../../lib/api/client';
import { useProblem } from '../../../../../lib/queries/problems';
import { BackToPlanItem } from '../../../../../components/problems/plan-item-link';
import { ProblemWorkspace } from '../../../../../components/problems/problem-workspace';
import { Button } from '../../../../../components/ui/button';

const NOTE = 'max-w-[800px] border-b border-border-token py-8 font-sans text-sm text-fg-mute';

export default function MeProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, isLoading, error, refetch, isFetching } = useProblem(slug);
  if (isLoading) return <section role="status" className={NOTE}>Loading…</section>;
  if (error instanceof ApiErrorResponse && error.status === 404) {
    return <section role="alert" className={NOTE}>Problem not found.</section>;
  }
  if (error || !data) {
    return (
      <section role="alert" className={NOTE}>
        <p>Could not load this problem.</p>
        <Button variant="ghost" size="sm" className="mt-4" disabled={isFetching} onClick={() => refetch()}>
          Try again
        </Button>
      </section>
    );
  }
  return (
    <>
      <BackToPlanItem />
      <ProblemWorkspace key={data.slug} problem={data} />
    </>
  );
}
