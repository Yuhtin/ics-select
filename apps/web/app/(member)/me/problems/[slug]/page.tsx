'use client';

import { use } from 'react';
import { useProblem } from '../../../../../lib/queries/problems';
import { ProblemWorkspace } from '../../../../../components/problems/problem-workspace';

const NOTE = 'max-w-[800px] border-b border-border-token py-8 font-sans text-sm text-fg-mute';

export default function MeProblemPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const { data, isLoading, error } = useProblem(slug);
  if (isLoading) return <section role="status" className={NOTE}>Loading…</section>;
  if (error || !data) return <section role="alert" className={NOTE}>Problem not found.</section>;
  return <ProblemWorkspace key={data.slug} problem={data} />;
}
