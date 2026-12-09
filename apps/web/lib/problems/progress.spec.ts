import { describe, expect, it } from 'vitest';
import { solvedLabel } from './progress';

const OPENED = '2026-12-09T15:00:00.000Z';
const at = (solutionViewedAt: string | null, firstSolvedAt: string | null) => ({
  firstOpenedAt: OPENED, solutionViewedAt, firstSolvedAt,
});

describe('solvedLabel', () => {
  it('is null while the progress is unknown or the problem is not solved', () => {
    expect(solvedLabel(undefined)).toBeNull();
    expect(solvedLabel(at(null, null))).toBeNull();
    expect(solvedLabel(at('2026-12-09T15:10:00.000Z', null))).toBeNull();
  });

  it('is "Solved" with no view recorded', () => {
    expect(solvedLabel(at(null, '2026-12-09T15:30:00.000Z'))).toBe('Solved');
  });

  it('says so when the view is strictly earlier than the first accepted submission', () => {
    expect(solvedLabel(at('2026-12-09T15:29:59.999Z', '2026-12-09T15:30:00.000Z'))).toBe(
      'Solved after viewing the solution',
    );
  });

  it('is "Solved" when the view is at the same instant or later', () => {
    expect(solvedLabel(at('2026-12-09T15:30:00.000Z', '2026-12-09T15:30:00.000Z'))).toBe('Solved');
    expect(solvedLabel(at('2026-12-09T15:30:00.001Z', '2026-12-09T15:30:00.000Z'))).toBe('Solved');
  });
});
