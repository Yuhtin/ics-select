'use client';

import { useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { Button } from '../ui/button';
import { inline } from './inline-text';

/** The problem's hints, hidden at first and revealed in order, one per click. */
export function ProblemHints({ hints }: { hints: string[] }) {
  const [revealed, setRevealed] = useState(0);
  if (hints.length === 0) return null;
  return (
    <section aria-label="Hints" className="space-y-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Hints</h2>
        <span data-testid="hints-progress" className="font-mono text-[11px] tabular-nums text-fg-mute">
          {revealed} of {hints.length} shown
        </span>
      </div>
      <ol aria-live="polite" className="space-y-3">
        {hints.slice(0, revealed).map((hint, i) => (
          <li key={i} data-testid="problem-hint" className="rounded-card border border-border-token bg-surface p-4">
            <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Hint {i + 1}</h3>
            <p className="mt-2 font-sans text-[15px] leading-relaxed text-fg-soft">{inline(hint)}</p>
          </li>
        ))}
      </ol>
      {revealed < hints.length && (
        <Button variant="ghost" size="sm" onClick={() => setRevealed((n) => Math.min(n + 1, hints.length))}>
          <Lightbulb aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          {revealed === 0 ? 'Show a hint' : 'Show next hint'}
        </Button>
      )}
    </section>
  );
}
