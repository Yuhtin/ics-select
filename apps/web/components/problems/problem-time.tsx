import { activeTimeLabel } from '../../lib/problems/activity-clock';

/** The member's own active time on the problem, in whole minutes. Nothing below one minute. */
export function ProblemTime({ seconds }: { seconds: number }) {
  const label = activeTimeLabel(seconds);
  if (!label) return null;
  return (
    <p data-testid="problem-time" className="font-sans text-xs text-fg-mute">
      Time on this problem · <span className="font-mono tabular-nums">{label}</span>
    </p>
  );
}
