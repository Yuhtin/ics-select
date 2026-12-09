'use client';

import { useEffect, useId, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { clsx } from 'clsx';
import { Plus, X } from 'lucide-react';
import type { JsonValue, ProblemParam } from '@ics-select/shared';
import {
  emptyCustomCase,
  fieldMaxLength,
  isEmptyCustomCase,
  parseCustomCase,
  readCustomCase,
  saveCustomCase,
  type CustomCaseDraft,
} from '../../lib/problems/custom-case';
import { browserDraftStorage, type DraftScope } from '../../lib/problems/draft-storage';
import { Button } from '../ui/button';
import { CODE_TEXT } from './case-output';

/** What Run finds in the custom case: not in use, not valid, or the arguments to call the function with. */
export type CustomCaseRead = { kind: 'off' } | { kind: 'invalid' } | { kind: 'ready'; args: JsonValue[] };

export interface CustomCaseHandle {
  /**
   * Validates what is typed. An invalid case shows what is wrong beside its
   * fields and takes the focus. A case with nothing typed is not in use.
   */
  read(): CustomCaseRead;
}

interface CustomCaseInputProps {
  ref?: Ref<CustomCaseHandle>;
  /** Whose case, of which problem, in which language. Read once: remount to change it. */
  scope: DraftScope;
  params: ProblemParam[];
  /** The arguments of an example of the problem, shown as placeholders. */
  example?: JsonValue[];
}

type Problems = { errors: (string | null)[]; general: string | null };

const PLACEHOLDER_MAX_LENGTH = 60;
const NOT_STORED = 'Custom case not saved: this browser could not store it';

function placeholderOf(value: JsonValue | undefined): string | undefined {
  if (value === undefined) return undefined;
  const text = JSON.stringify(value);
  return text.length <= PLACEHOLDER_MAX_LENGTH ? text : undefined;
}

/**
 * The member's own case for Run: one JSON value per parameter. What is typed
 * is kept in this browser for the member, the problem and the language.
 */
export function CustomCaseInput({ ref, scope, params, example }: CustomCaseInputProps) {
  const [draft, setDraft] = useState<CustomCaseDraft>(
    () => readCustomCase(browserDraftStorage(), scope, params.length) ?? emptyCustomCase(params.length),
  );
  const [problems, setProblems] = useState<Problems | null>(null);
  // Whether the last change was kept in this browser.
  const [stored, setStored] = useState(true);
  const fields = useRef<(HTMLTextAreaElement | null)[]>([]);
  // Where the focus goes after the member adds or removes the case.
  const focusAfterToggle = useRef(false);
  const id = useId();

  const update = (next: CustomCaseDraft) => {
    setDraft(next);
    setStored(saveCustomCase(browserDraftStorage(), scope, next));
  };

  useEffect(() => {
    if (!focusAfterToggle.current) return;
    focusAfterToggle.current = false;
    if (draft.enabled) fields.current[0]?.focus();
    else document.getElementById(`${id}-add`)?.focus();
  }, [draft.enabled, id]);

  useImperativeHandle(ref, () => ({
    read() {
      if (!draft.enabled || isEmptyCustomCase(draft.inputs)) {
        setProblems(null);
        return { kind: 'off' };
      }
      const parsed = parseCustomCase(params, draft.inputs);
      if (parsed.ok) {
        setProblems(null);
        return { kind: 'ready', args: parsed.args };
      }
      setProblems({ errors: parsed.errors, general: parsed.general });
      const firstInvalid = parsed.errors.findIndex((e) => e !== null);
      fields.current[Math.max(firstInvalid, 0)]?.focus();
      return { kind: 'invalid' };
    },
  }));

  const toggle = (enabled: boolean) => {
    focusAfterToggle.current = true;
    setProblems(null);
    update({ ...draft, enabled });
  };

  const edit = (index: number, text: string) => {
    update({ ...draft, inputs: draft.inputs.map((current, i) => (i === index ? text : current)) });
    // The message of a field goes away as the field is edited.
    setProblems((p) => p && { errors: p.errors.map((e, i) => (i === index ? null : e)), general: null });
  };

  // A function without parameters has nothing to enter.
  if (params.length === 0) return null;

  if (!draft.enabled) {
    return (
      <section
        aria-label="Custom case"
        data-testid="custom-case"
        className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border-token bg-surface px-4 py-3"
      >
        <p className="font-sans text-sm text-fg-mute">Try your code on an input of your own.</p>
        <Button id={`${id}-add`} variant="ghost" size="sm" className="min-h-9" onClick={() => toggle(true)}>
          <Plus aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          Add custom case
        </Button>
      </section>
    );
  }

  return (
    <section
      aria-label="Custom case"
      data-testid="custom-case"
      className="rounded-card border border-border-token bg-surface p-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-3">
          <h2 className="font-sans text-xs font-semibold uppercase tracking-label text-fg-mute">Custom case</h2>
          {/* Always present, so a change of its text is announced. */}
          <span role="status" data-testid="custom-case-status" className="font-sans text-xs text-fg-mute">
            {stored ? '' : NOT_STORED}
          </span>
        </div>
        <Button variant="ghost" size="sm" className="min-h-9" onClick={() => toggle(false)}>
          <X aria-hidden="true" className="h-4 w-4" strokeWidth={1.5} />
          Remove
        </Button>
      </div>
      <p id={`${id}-hint`} className="mt-2 font-sans text-sm text-fg-mute">
        One JSON value per parameter. Run calls your function with it after the examples and shows what it returned.
        Submit does not use it. Left empty, Run uses the examples only.
      </p>
      <div className="mt-4 space-y-3">
        {params.map((param, i) => {
          const error = problems?.errors[i] ?? null;
          const fieldId = `${id}-field-${i}`;
          return (
            <div key={i}>
              <label htmlFor={fieldId} className="flex flex-wrap items-baseline gap-x-2">
                <span className={`${CODE_TEXT} text-fg`}>{param.name}</span>
                <span className="font-mono text-xs text-fg-mute">{param.type}</span>
              </label>
              <textarea
                id={fieldId}
                ref={(node) => {
                  fields.current[i] = node;
                }}
                data-testid="custom-case-field"
                rows={1}
                value={draft.inputs[i] ?? ''}
                onChange={(event) => edit(i, event.target.value)}
                // The fields share one limit: each holds what the others leave of it.
                maxLength={fieldMaxLength(draft.inputs, i)}
                placeholder={placeholderOf(example?.[i])}
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                autoComplete="off"
                aria-invalid={error !== null}
                aria-describedby={error ? `${fieldId}-error` : `${id}-hint`}
                className={clsx(
                  CODE_TEXT,
                  'mt-1 block min-h-10 w-full resize-y rounded-input border bg-surface px-3 py-2 text-fg placeholder:text-fg-faint',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                  error ? 'border-danger' : 'border-border-token',
                )}
              />
              {error && (
                <p id={`${fieldId}-error`} role="alert" data-testid="custom-case-error" className="mt-1 font-sans text-xs text-danger">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      {problems?.general && (
        <p role="alert" data-testid="custom-case-error" className="mt-3 font-sans text-xs text-danger">
          {problems.general}
        </p>
      )}
    </section>
  );
}
