import type { ReactNode } from 'react';

/** The block the problem page shows in place of the workspace: loading, not found, could not load. */
export function ProblemPageNote({ role, children }: { role: 'status' | 'alert'; children: ReactNode }) {
  return (
    <section role={role} className="max-w-[800px] border-b border-border-token py-8 font-sans text-sm text-fg-mute">
      {children}
    </section>
  );
}
