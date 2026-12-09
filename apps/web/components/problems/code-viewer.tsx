'use client';

import { useEffect, useRef } from 'react';
import { EditorView, highlightSpecialChars, lineNumbers } from '@codemirror/view';
import { python } from '@codemirror/lang-python';
import { pythonHighlighting } from '@/lib/problems/editor-highlight';
import { editorTheme } from './code-editor';

interface CodeViewerProps {
  code: string;
  ariaLabel?: string;
}

/**
 * Python code shown as text with the highlighting of the editor. The content
 * is not editable and the view has no key bindings: it only displays.
 */
export default function CodeViewer({ code, ariaLabel = 'Submitted code' }: CodeViewerProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!host.current) return;
    const view = new EditorView({
      doc: code,
      parent: host.current,
      extensions: [
        lineNumbers(),
        // Control and direction characters are drawn as visible marks, as in the editor.
        highlightSpecialChars(),
        python(),
        pythonHighlighting,
        editorTheme,
        EditorView.editable.of(false),
        EditorView.contentAttributes.of({ 'aria-label': ariaLabel, 'aria-readonly': 'true', tabindex: '0' }),
      ],
    });
    return () => view.destroy();
  }, [code, ariaLabel]);

  return <div ref={host} data-testid="code-viewer" className="max-h-[420px] overflow-auto [&_.cm-editor]:bg-surface" />;
}
