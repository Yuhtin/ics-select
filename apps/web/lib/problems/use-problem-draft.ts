'use client';

import { useEffect, useState } from 'react';
import {
  browserDraftStorage,
  createDraftSaver,
  readDraft,
  type DraftScope,
  type SaveOutcome,
} from './draft-storage';

/** `none`: the editor holds the starter code. `unsaved`: the last write did not store the code. */
export type DraftStatus = 'none' | 'saved' | 'unsaved';

const STATUS: Record<SaveOutcome, DraftStatus> = {
  saved: 'saved',
  cleared: 'none',
  'too-long': 'unsaved',
  failed: 'unsaved',
};

interface ProblemDraftOptions {
  /** Null when no member is known: nothing is stored. */
  memberId: string | null;
  slug: string;
  language: string;
  starterCode: string;
}

/**
 * The member's draft of one problem, kept in the browser. `initialCode` is the
 * stored draft, or the starter code when there is none. Edits are saved shortly
 * after the last one, and at once when the page is hidden or left. The scope is
 * read on mount: remount the caller to change member or problem.
 */
export function useProblemDraft({ memberId, slug, language, starterCode }: ProblemDraftOptions) {
  const [{ initialCode, saver }] = useState(() => {
    const storage = browserDraftStorage();
    const scope: DraftScope | null = memberId === null ? null : { memberId, slug, language };
    return {
      initialCode: readDraft(storage, scope, starterCode) ?? starterCode,
      saver: createDraftSaver({ storage, scope, starterCode, onOutcome: (outcome) => setStatus(STATUS[outcome]) }),
    };
  });
  const [status, setStatus] = useState<DraftStatus>(initialCode === starterCode ? 'none' : 'saved');

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') saver.flush();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', saver.flush);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', saver.flush);
      // Leaving the problem page inside the app saves the pending edit too.
      saver.flush();
    };
  }, [saver]);

  return {
    initialCode,
    status,
    /** The member edited the code. */
    edit: saver.schedule,
    /** The editor's code was replaced as a whole: it becomes the draft at once. */
    replace: saver.saveNow,
    /** Back to the starter code: the stored draft is removed. */
    reset: saver.reset,
  };
}
