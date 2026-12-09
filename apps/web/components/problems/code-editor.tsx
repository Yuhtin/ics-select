'use client';

import { useEffect, useRef } from 'react';
import { EditorView, basicSetup } from 'codemirror';
import { keymap } from '@codemirror/view';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { python } from '@codemirror/lang-python';
import { tags } from '@lezer/highlight';

const token = (name: string) => `hsl(var(--${name}))`;

// Colors come from the design tokens, so the editor follows light and dark.
const theme = EditorView.theme({
  '&': { color: token('fg'), backgroundColor: token('surface'), fontSize: '13px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-jetbrains-mono), ui-monospace, monospace', lineHeight: '1.6' },
  '.cm-content': { caretColor: token('fg'), padding: '12px 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: token('fg') },
  '.cm-gutters': { backgroundColor: token('surface'), color: token('fg-faint'), border: 'none' },
  '.cm-activeLine': { backgroundColor: 'hsl(var(--surface-hover) / 0.6)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: token('fg-soft') },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'hsl(var(--primary) / 0.18)' },
  '.cm-selectionMatch': { backgroundColor: 'hsl(var(--primary) / 0.1)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'hsl(var(--primary) / 0.16)', outline: 'none' },
  '.cm-tooltip': { backgroundColor: token('surface'), border: `1px solid ${token('border')}`, color: token('fg') },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: token('surface-strong'), color: token('fg') },
  '.cm-panels': { backgroundColor: token('bg-subtle'), color: token('fg') },
  '.cm-foldPlaceholder': { backgroundColor: token('surface-strong'), border: 'none', color: token('fg-mute') },
});

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword], color: token('primary') },
  { tag: [tags.string, tags.special(tags.string)], color: token('success') },
  { tag: [tags.number, tags.bool, tags.null], color: token('reflect') },
  { tag: tags.comment, color: token('fg-mute'), fontStyle: 'italic' },
  { tag: [tags.function(tags.definition(tags.variableName)), tags.definition(tags.className)], fontWeight: '600' },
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

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      doc: initial.current,
      parent: host.current,
      extensions: [
        basicSetup,
        keymap.of([indentWithTab]),
        indentUnit.of('    '),
        python(),
        syntaxHighlighting(highlight),
        theme,
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) onChangeRef.current(update.state.doc.toString());
        }),
      ],
    });
    return () => view.destroy();
  }, [ariaLabel]);

  return <div ref={host} data-testid="code-editor" className="min-h-[320px] [&_.cm-editor]:min-h-[320px]" />;
}
