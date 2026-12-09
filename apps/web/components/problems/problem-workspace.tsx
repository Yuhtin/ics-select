'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Play } from 'lucide-react';
import { judge, judgeCase, type Judgement } from '@ics-select/shared';
import type { ProblemDto } from '../../lib/queries/problems';
import { getCodeRunner } from '../../lib/problems/code-runner';
import { Button } from '../ui/button';
import { StudioPageHeader } from '../member/studio-page-header';
import { ProblemStatement } from './problem-statement';
import { RunResults } from './run-results';

const EditorFallback = () => (
  <div role="status" className="flex min-h-[320px] items-center justify-center font-sans text-sm text-fg-mute">
    Loading editor…
  </div>
);

// CodeMirror is only downloaded when a problem page is opened.
const CodeEditor = dynamic(() => import('./code-editor'), { ssr: false, loading: EditorFallback });

const DIFFICULTY_LABEL = { EASY: 'Easy', MEDIUM: 'Medium', HARD: 'Hard' } as const;
const LANGUAGE_LABEL = { python: 'Python 3' } as const;
// Matches the `lg:` breakpoint of the grid below.
const EDITOR_LAYOUT_QUERY = '(min-width: 1024px)';

export function ProblemWorkspace({ problem }: { problem: ProblemDto }) {
  const code = useRef(problem.starterCode);
  const [running, setRunning] = useState(false);
  const [judgement, setJudgement] = useState<Judgement | null>(null);
  const [runError, setRunError] = useState<string | null>(null);

  useEffect(() => {
    const runner = getCodeRunner();
    // Warm up only where the two-column editor layout is shown; elsewhere the
    // interpreter loads on the first Run.
    if (window.matchMedia(EDITOR_LAYOUT_QUERY).matches) runner.prepare?.();
    // Leaving the page releases the interpreter.
    return () => runner.dispose?.();
  }, []);

  const run = async () => {
    if (running) return;
    setRunning(true);
    setRunError(null);
    try {
      const executions = await getCodeRunner().run({
        code: code.current,
        language: problem.language,
        problem: {
          functionName: problem.functionName,
          params: problem.params,
          ...(problem.constraints && { constraints: problem.constraints }),
        },
        cases: problem.examples.map((e) => ({ args: e.args })),
        // Nothing runs past the first case that does not pass.
        stopWhen: (execution, index) =>
          judgeCase(problem.examples[index].expected, execution, problem.comparison) !== 'PASSED',
      });
      // Run judges the example cases only and stores nothing.
      setJudgement(judge(problem.examples, executions, problem.comparison));
    } catch (err) {
      setJudgement(null);
      setRunError(err instanceof Error ? err.message : 'Could not run your code.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-8">
      <StudioPageHeader
        eyebrow={['Problem', problem.difficulty && DIFFICULTY_LABEL[problem.difficulty]].filter(Boolean).join(' · ')}
        title={problem.title}
        action={
          problem.sourceUrl && (
            <a
              href={problem.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-2 rounded-input font-sans text-sm text-fg-soft underline decoration-1 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              Original problem
              <ExternalLink aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
            </a>
          )
        }
      />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-10">
        <ProblemStatement problem={problem} />

        <div className="min-w-0 space-y-6">
          <section aria-label="Editor" className="overflow-hidden rounded-card border border-border-token bg-surface">
            <div className="flex items-center justify-between gap-3 border-b border-border-token px-4 py-2">
              <span className="font-mono text-[11px] uppercase tracking-label text-fg-mute">
                {LANGUAGE_LABEL[problem.language]}
              </span>
              <Button size="sm" onClick={run} disabled={running} aria-busy={running} className="min-h-9">
                {running ? (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                ) : (
                  <Play aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
                )}
                {running ? 'Running…' : 'Run'}
              </Button>
            </div>
            <CodeEditor initialValue={problem.starterCode} onChange={(value) => (code.current = value)} />
          </section>

          <section aria-label="Results" aria-live="polite" className="space-y-4">
            <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Results</h2>
            {runError ? (
              <p role="alert" className="rounded-card border border-border-token border-l-[3px] border-l-danger bg-surface p-4 font-sans text-sm text-fg-soft">
                {runError}
              </p>
            ) : judgement ? (
              <RunResults problem={problem} judgement={judgement} />
            ) : (
              <p className="font-sans text-sm text-fg-mute">
                {running ? 'Running your code against the examples…' : 'Run your code to check it against the examples.'}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
