import { Fragment, type ReactNode } from 'react';
import type { ProblemDto } from '../../lib/queries/problems';
import { formatArgs, formatValue } from '../../lib/problems/format';

const CODE = 'rounded-input bg-surface-strong px-1.5 py-0.5 font-mono text-[0.86em] text-fg';

function inline(text: string): ReactNode {
  // Odd segments sit between backticks.
  return text.split('`').map((part, i) =>
    i % 2 === 1 ? <code key={i} className={CODE}>{part}</code> : <Fragment key={i}>{part}</Fragment>,
  );
}

/** Renders the statement's markdown subset: paragraphs, `- ` bullets, `## ` headings, inline code. */
export function StatementBody({ source }: { source: string }) {
  const blocks = source.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  return (
    <div className="space-y-4 font-sans text-[15px] leading-relaxed text-fg-soft">
      {blocks.map((block, i) => {
        if (block.startsWith('## ')) {
          return (
            <h2 key={i} className="pt-2 font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">
              {block.slice(3)}
            </h2>
          );
        }
        const lines = block.split('\n');
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <ul key={i} className="list-disc space-y-1.5 pl-5 marker:text-fg-faint">
              {lines.map((l, j) => <li key={j}>{inline(l.slice(2))}</li>)}
            </ul>
          );
        }
        return <p key={i}>{inline(lines.join(' '))}</p>;
      })}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-baseline gap-3">
      <dt className="font-sans text-xs text-fg-mute">{label}</dt>
      <dd className="overflow-x-auto whitespace-pre font-mono text-[13px] text-fg">{value}</dd>
    </div>
  );
}

// Shown with the examples when the judge ignores order: each example lists one
// of the accepted orders.
const ORDER_NOTE: Partial<Record<ProblemDto['comparison'], string>> = {
  ANY_ORDER_OUTER: 'The output list is accepted in any order.',
  ANY_ORDER_NESTED: 'The output is accepted in any order, in the outer list and inside each inner list.',
};

export function ProblemStatement({ problem }: { problem: ProblemDto }) {
  const orderNote = ORDER_NOTE[problem.comparison];
  return (
    <article aria-label="Statement" className="min-w-0 space-y-8">
      <StatementBody source={problem.statement} />
      <section aria-label="Examples" className="space-y-3">
        {orderNote && (
          <p data-testid="order-note" className="font-sans text-sm text-fg-mute">
            {orderNote}
          </p>
        )}
        {problem.examples.map((ex, i) => (
          <div key={i} data-testid="problem-example" className="rounded-card border border-border-token bg-surface p-4">
            <h3 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Example {i + 1}</h3>
            <dl className="mt-3 space-y-2">
              <Field label="Input" value={formatArgs(problem.params, ex.args)} />
              <Field label="Output" value={formatValue(ex.expected)} />
            </dl>
          </div>
        ))}
      </section>
    </article>
  );
}
