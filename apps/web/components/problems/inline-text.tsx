import { Fragment, type ReactNode } from 'react';

const CODE = 'rounded-input bg-surface-strong px-1.5 py-0.5 font-mono text-[0.86em] text-fg';

/** Text of a statement or hint, with its `code` spans rendered as code. */
export function inline(text: string): ReactNode {
  // Odd segments sit between backticks.
  return text.split('`').map((part, i) =>
    i % 2 === 1 ? <code key={i} className={CODE}>{part}</code> : <Fragment key={i}>{part}</Fragment>,
  );
}
