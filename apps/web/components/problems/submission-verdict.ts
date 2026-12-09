import { AlertTriangle, type LucideIcon } from 'lucide-react';
import { VERDICT_LABELS, type SubmissionVerdict, type Verdict } from '@ics-select/shared';
import { VERDICT_STYLE } from './run-results';

export interface VerdictDisplay {
  label: string;
  icon: LucideIcon;
  text: string;
  border: string;
}

/** "CONSTRAINT_VIOLATED" -> "Constraint Violated". */
const titleCase = (verdict: string) =>
  verdict.toLowerCase().split('_').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/**
 * Label and style for a stored submission's verdict. A stored verdict the
 * judge on this page does not produce is shown as a failure, named after its
 * value.
 */
export function verdictDisplay(verdict: SubmissionVerdict): VerdictDisplay {
  const style = (VERDICT_STYLE as Partial<Record<string, (typeof VERDICT_STYLE)[Verdict]>>)[verdict];
  const label = (VERDICT_LABELS as Partial<Record<string, string>>)[verdict];
  return {
    label: label ?? titleCase(verdict),
    icon: style?.icon ?? AlertTriangle,
    text: style?.text ?? 'text-danger',
    border: style?.border ?? 'border-danger',
  };
}
