'use client';

import { useEffect, useId, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { keymap, type Command } from '@codemirror/view';
import { indentLess, indentMore } from '@codemirror/commands';
import { indentUnit } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { pythonHighlighting } from '@/lib/problems/editor-highlight';

const INDENT = 4;

const token = (name: string) => `hsl(var(--${name}))`;

// Colors come from the design tokens, so the editor follows light and dark.
const theme = EditorView.theme({
  '&': {
    color: token('fg'),
    backgroundColor: token('surface'),
    fontSize: '13px',
    // Code renders as typed: `->`, `!=`, `<=` and `==` stay separate characters.
    fontVariantLigatures: 'none',
    fontFeatureSettings: '"liga" 0, "calt" 0',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-jetbrains-mono), ui-monospace, monospace', lineHeight: '1.6' },
  '.cm-content': { caretColor: token('fg'), padding: '12px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: token('fg') },
  '.cm-gutters': { backgroundColor: token('surface'), color: token('fg-faint'), border: 'none' },
  '.cm-activeLine': { backgroundColor: token('surface-hover') },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: token('fg-soft') },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'hsl(var(--primary) / 0.18)' },
  '.cm-selectionMatch': { backgroundColor: 'hsl(var(--primary) / 0.1)' },
  '&.cm-focused .cm-matchingBracket': {
    backgroundColor: 'hsl(var(--primary) / 0.22)',
    outline: '1px solid hsl(var(--primary) / 0.55)',
    color: token('fg'),
  },
  '&.cm-focused .cm-nonmatchingBracket': { backgroundColor: 'hsl(var(--danger) / 0.22)', color: token('fg') },
  '.cm-tooltip': { backgroundColor: token('surface'), border: `1px solid ${token('border')}`, color: token('fg') },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: token('surface-strong'), color: token('fg') },
  '.cm-panels': { backgroundColor: token('bg-subtle'), color: token('fg') },
  '.cm-foldPlaceholder': { backgroundColor: token('surface-strong'), border: 'none', color: token('fg-mute') },
});

/** Tab indents the selected lines, or moves the cursor to the next indent stop. */
const indentOrInsert: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  if (state.selection.ranges.some((range) => !range.empty)) return indentMore(view);
  const { head } = state.selection.main;
  const column = head - state.doc.lineAt(head).from;
  view.dispatch(state.replaceSelection(' '.repeat(INDENT - (column % INDENT))), {
    scrollIntoView: true,
    userEvent: 'input.indent',
  });
  return true;
};

/** Escape hands the next Tab back to the browser, so the keyboard can leave the editor. */
const releaseTab: Command = (view) => {
  view.setTabFocusMode(2000);
  return false;
};

const editorKeymap = keymap.of([
  { key: 'Tab', run: indentOrInsert, shift: indentLess },
  { key: 'Escape', run: releaseTab },
]);

interface CodeEditorProps {
  initialValue: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}

/** CodeMirror 6 editor for Python. Uncontrolled: `initialValue` is read once. */
export default function CodeEditor({ initialValue, onChange, ariaLabel = 'Code editor' }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initial = useRef(initialValue);
  const hintId = useId();

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      doc: initial.current,
      parent: host.current,
      extensions: [
        // Ahead of the basic setup, so Escape is seen before its own bindings.
        editorKeymap,
        basicSetup,
        indentUnit.of(' '.repeat(INDENT)),
        python(),
        pythonHighlighting,
        theme,
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel, 'aria-describedby': hintId }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
      ],
    });
    return () => view.destroy();
  }, [ariaLabel, hintId]);

  return (
    <>
      <div ref={host} data-testid="code-editor" className="min-h-[320px] [&_.cm-editor]:min-h-[320px]" />
      <p id={hintId} className="sr-only">
        Tab indents. Press Escape, then Tab, to leave the editor.
      </p>
    </>
  );
}
