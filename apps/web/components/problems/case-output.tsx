import { Fragment } from 'react';
import { ChevronRight } from 'lucide-react';
import { CASE_OUTPUT_MAX_LENGTH, type CaseOutput, type TraceFrame } from '@ics-select/shared';

/** Text a program wrote, or an interpreter message: monospace, every character as typed. */
export const CODE_TEXT = 'code-text font-mono text-[13px] leading-relaxed';

const TRUNCATED = `Truncated: only the first ${CASE_OUTPUT_MAX_LENGTH.toLocaleString('en-US')} characters were kept.`;
const UNAVAILABLE = 'The output of this case could not be read.';

/** One output stream of a case. The text is shown as plain text, as it was written. */
function OutputStream({ label, testId, text, truncated }: { label: string; testId: string; text: string; truncated: boolean }) {
  return (
    <div data-testid={testId}>
      <h4 className="font-sans text-xs text-fg-mute">{label}</h4>
      <pre
        // Scrolls on both axes, so it is reachable from the keyboard.
        tabIndex={0}
        aria-label={label}
        className={`${CODE_TEXT} mt-1 max-h-60 overflow-auto whitespace-pre rounded-input border border-border-token bg-bg-subtle p-3 text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary`}
      >
        {text}
      </pre>
      {truncated && (
        <p data-testid="output-truncated" className="mt-1 font-sans text-xs text-fg-soft">
          {TRUNCATED}
        </p>
      )}
    </div>
  );
}

/** What a case wrote to stdout and stderr. Renders nothing for a case that wrote nothing. */
export function CaseStreams({ output }: { output: CaseOutput }) {
  const stderr = output.stderr ?? '';
  const stdoutShown = output.stdout !== '' || output.stdoutTruncated === true;
  const stderrShown = stderr !== '' || output.stderrTruncated === true;
  const unavailable = output.outputUnavailable === true;
  if (!stdoutShown && !stderrShown && !unavailable) return null;
  return (
    <div className="mt-3 space-y-3">
      {unavailable && (
        <p data-testid="output-unavailable" className="font-sans text-xs text-fg-soft">
          {UNAVAILABLE}
        </p>
      )}
      {stdoutShown && (
        <OutputStream label="Stdout" testId="case-stdout" text={output.stdout} truncated={output.stdoutTruncated === true} />
      )}
      {stderrShown && (
        <OutputStream label="Stderr" testId="case-stderr" text={stderr} truncated={output.stderrTruncated === true} />
      )}
    </div>
  );
}

const LINE_LINK =
  'rounded-input font-mono text-xs text-fg-soft underline decoration-1 underline-offset-2 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

function LineReference({ frame, onGoToLine }: { frame: TraceFrame; onGoToLine?: (line: number) => void }) {
  // `<module>` is code outside any function: the line says enough.
  const where = frame.name && frame.name !== '<module>' ? `line ${frame.line} in ${frame.name}` : `line ${frame.line}`;
  if (!onGoToLine) return <span className="font-mono text-xs text-fg-soft">{where}</span>;
  return (
    <button
      type="button"
      data-testid="error-line"
      aria-label={`Go to ${where} in the editor`}
      onClick={() => onGoToLine(frame.line)}
      className={LINE_LINK}
    >
      {where}
    </button>
  );
}

/**
 * Where an error points in the member's code: the line, or the calls that led
 * to it, outermost first. Each one moves the editor's cursor to its line.
 */
export function ErrorLocation({ output, onGoToLine }: { output: CaseOutput; onGoToLine?: (line: number) => void }) {
  const trace = output.errorTrace ?? [];
  const frames = trace.length > 0 ? trace : typeof output.errorLine === 'number' ? [{ line: output.errorLine, name: '' }] : [];
  if (frames.length === 0) return null;
  return (
    <p data-testid="error-location" className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-sans text-xs text-fg-mute">
      <span>In your code:</span>
      {frames.map((frame, i) => (
        <Fragment key={i}>
          {i > 0 && <ChevronRight aria-hidden="true" className="h-3 w-3 shrink-0" strokeWidth={1.5} />}
          <LineReference frame={frame} onGoToLine={onGoToLine} />
        </Fragment>
      ))}
    </p>
  );
}
