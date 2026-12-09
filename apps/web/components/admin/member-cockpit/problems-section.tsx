'use client';
import { useAdminMemberProblems, type MemberProblemsRange } from '../../../lib/queries/admin-member-problems';
import { ProblemsStrip } from './problems-strip';
import { ProblemsTopicTable } from './problems-topic-table';

type Props = { memberId: string; cycleId: string | null; range: MemberProblemsRange };

/**
 * What the member did on the problems, next to the self-study of the same
 * topics. Renders nothing, wrapper included, while it loads, when it cannot be
 * loaded, and for a member with no submission and no time on problems.
 */
export function ProblemsSection({ memberId, cycleId, range }: Props) {
  const { data } = useAdminMemberProblems(memberId, cycleId, range);
  if (!data?.hasActivity) return null;
  return (
    <section aria-label="Problems" data-testid="problems-section" className="space-y-4">
      <ProblemsStrip data={data} />
      <ProblemsTopicTable data={data} />
    </section>
  );
}
