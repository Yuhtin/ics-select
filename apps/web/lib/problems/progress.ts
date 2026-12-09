import type { ProblemProgressDto } from '../queries/problems';

/**
 * How the problem was solved, for the history's heading; null while it is not
 * solved. "After viewing" needs a view recorded strictly before the first
 * accepted submission.
 */
export function solvedLabel(progress: ProblemProgressDto | undefined): string | null {
  if (!progress?.firstSolvedAt) return null;
  const viewedFirst =
    progress.solutionViewedAt !== null && Date.parse(progress.solutionViewedAt) < Date.parse(progress.firstSolvedAt);
  return viewedFirst ? 'Solved after viewing the solution' : 'Solved';
}
