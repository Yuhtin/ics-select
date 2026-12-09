'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  browserDraftStorage,
  createDraftSaver,
  readDraft,
  type DraftScope,
  type SaveOutcome,
} from './draft-storage';

/**
 * `none`: the editor holds the starter code. `too-long`: the code is longer
 * than a draft can be. `unsaved`: the browser did not store the last write.
 */
export type DraftStatus = 'none' | 'saved' | 'too-long' | 'unsaved';

const STATUS: Record<SaveOutcome, DraftStatus> = {
  saved: 'saved',
  cleared: 'none',
  'too-long': 'too-long',
  failed: 'unsaved',
};

interface ProblemDraftOptions {
  /** Null while the signed-in member is not known. */
  memberId: string | null;
  slug: string;
  language: string;
  starterCode: string;
  /** Whether the page has an editor for a known member. Otherwise the storage is neither read nor written. */
  enabled: boolean;
  /**
   * Called with the code the editor should hold when the draft is read after
   * the first render, because the page started without an editor.
   */
  onLateRead?: (code: string) => void;
}

const nothing = () => {};

/**
 * The member's draft of one problem, kept in the browser. The draft is read
 * the first time `enabled` is true: on the first render, where `initialCode`
 * is then the stored draft or the starter code, or later, where `initialCode`
 * stays null and `onLateRead` receives the code instead.
 * Edits are saved shortly after the last one, and at once when the page is
 * hidden or left, or when `enabled` turns false. The scope is read once:
 * remount the caller to change member or problem.
 */
export function useProblemDraft({ memberId, slug, language, starterCode, enabled, onLateRead }: ProblemDraftOptions) {
  // Called only while enabled, where the member is known; without one nothing is stored.
  const load = () => {
    const storage = browserDraftStorage();
    const scope: DraftScope | null = memberId === null ? null : { memberId, slug, language };
    const stored = readDraft(storage, scope, starterCode);
    return {
      initialCode: stored?.code ?? starterCode,
      stale: stored?.staleStarter ?? false,
      saver: createDraftSaver({
        storage,
        scope,
        starterCode,
        onOutcome: (outcome) => setStatus(STATUS[outcome]),
        // A draft of an earlier starter code stays recorded as such while it is edited.
        writtenAgainst: stored?.staleStarter ? stored.starter : undefined,
      }),
    };
  };
  const statusOf = (initialCode: string): DraftStatus => (initialCode === starterCode ? 'none' : 'saved');

  const [loaded, setLoaded] = useState(() => (enabled ? load() : null));
  const [status, setStatus] = useState<DraftStatus>(loaded ? statusOf(loaded.initialCode) : 'none');
  const [staleStarter, setStaleStarter] = useState(loaded?.stale ?? false);
  const [initialCode] = useState(loaded?.initialCode ?? null);
  const hasRead = useRef(loaded !== null);
  const onLateReadRef = useRef(onLateRead);
  onLateReadRef.current = onLateRead;
  // The editor is shown for the first time after the page loaded without one.
  // Before the screen is painted, so the editor is not seen with other code first.
  useLayoutEffect(() => {
    if (!enabled || hasRead.current) return;
    hasRead.current = true;
    const first = load();
    setLoaded(first);
    setStatus(statusOf(first.initialCode));
    setStaleStarter(first.stale);
    onLateReadRef.current?.(first.initialCode);
    // `load` reads the scope given on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);
  const saver = loaded?.saver ?? null;

  useEffect(() => {
    if (!saver || !enabled) return;
    const onHidden = () => {
      if (document.visibilityState === 'hidden') saver.flush();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', saver.flush);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', saver.flush);
      // Leaving the problem page inside the app, or the layout with the editor,
      // saves the pending edit too.
      saver.flush();
    };
  }, [saver, enabled]);

  const active = enabled ? saver : null;
  return {
    initialCode,
    status,
    /** Whether the restored draft was written against an earlier starter code. */
    staleStarter,
    /** The member edited the code. */
    edit: active?.schedule ?? nothing,
    /** The editor's code was replaced as a whole: it becomes the draft at once. */
    replace: active?.saveNow ?? nothing,
    /** Back to the starter code: the stored draft is removed. */
    reset: () => {
      if (!active) return;
      setStaleStarter(false);
      active.reset();
    },
    /** The member dismissed the note about the starter code: `code` is saved as a draft of the current one. */
    dismissStale: (code: string) => {
      if (!active) return;
      setStaleStarter(false);
      active.acknowledgeStarter();
      active.saveNow(code);
    },
  };
}
