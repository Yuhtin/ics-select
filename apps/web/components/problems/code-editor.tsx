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
export const editorTheme = EditorView.theme({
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
  // Translucent: the selection is drawn in a layer under the lines.
  '.cm-activeLine': { backgroundColor: token('syntax-active-line') },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: token('fg-soft') },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: token('syntax-selection') },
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

/** Visual column of `text`, with every tab reaching the next multiple of `tabSize`. */
function columnOf(text: string, tabSize: number): number {
  let column = 0;
  for (const char of text) column += char === '\t' ? tabSize - (column % tabSize) : 1;
  return column;
}

/** Tab indents the selected lines, or moves each cursor to its next indent stop. */
const indentOrInsert: Command = (view) => {
  const { state } = view;
  if (state.readOnly) return false;
  if (state.selection.ranges.some((range) => !range.empty)) return indentMore(view);
  const transaction = state.changeByRange((range) => {
    const line = state.doc.lineAt(range.head);
    const column = columnOf(line.text.slice(0, range.head - line.from), state.tabSize);
    const changes = state.changes({ from: range.head, insert: ' '.repeat(INDENT - (column % INDENT)) });
    return { changes, range: range.map(changes, 1) };
  });
  view.dispatch(state.update(transaction, { scrollIntoView: true, userEvent: 'input.indent' }));
  return true;
};

const editorKeymap = keymap.of([{ key: 'Tab', run: indentOrInsert, shift: indentLess }]);

/** A line to put the cursor on. A new `request` asks again, for the same line or another. */
export type EditorCursor = { line: number; request: number };

interface CodeEditorProps {
  initialValue: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
  /** Moves the cursor to a line, counted from 1, and focuses the editor. */
  cursor?: EditorCursor | null;
}

/** CodeMirror 6 editor for Python. Uncontrolled: `initialValue` is read once. */
export default function CodeEditor({ initialValue, onChange, ariaLabel = 'Code editor', cursor = null }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  // A request made before this editor existed was for another document.
  const handledRequest = useRef(cursor?.request ?? null);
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
        editorKeymap,
        basicSetup,
        indentUnit.of(' '.repeat(INDENT)),
        python(),
        pythonHighlighting,
        editorTheme,
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel, 'aria-describedby': hintId }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
      ],
    });
    editor.current = view;
    return () => {
      editor.current = null;
      view.destroy();
    };
  }, [ariaLabel, hintId]);

  useEffect(() => {
    const view = editor.current;
    if (!view || !cursor || cursor.request === handledRequest.current) return;
    handledRequest.current = cursor.request;
    // The code may have changed since the line was reported: stay inside the document.
    const line = view.state.doc.line(Math.min(Math.max(cursor.line, 1), view.state.doc.lines));
    view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
    view.focus();
  }, [cursor]);

  return (
    <div className="group">
      <div ref={host} data-testid="code-editor" className="min-h-[320px] [&_.cm-editor]:min-h-[320px]" />
      {/* Always in the layout, so focusing the editor does not move the page. */}
      <p
        id={hintId}
        data-testid="editor-keyboard-hint"
        className="bg-surface px-4 pb-2 pt-1 text-right font-sans text-[11px] text-fg-mute opacity-0 transition-opacity duration-150 group-focus-within:opacity-100"
      >
        Tab indents. Press Escape, then Tab, to leave the editor.
      </p>
    </div>
  );
}
