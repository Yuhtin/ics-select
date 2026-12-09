'use client';

import { useEffect, useState } from 'react';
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
  memberId: string;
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
  const [{ initialCode, initiallyStale, saver }] = useState(() => {
    const storage = browserDraftStorage();
    const scope: DraftScope = { memberId, slug, language };
    const stored = readDraft(storage, scope, starterCode);
    return {
      initialCode: stored?.code ?? starterCode,
      initiallyStale: stored?.staleStarter ?? false,
      saver: createDraftSaver({
        storage,
        scope,
        starterCode,
        onOutcome: (outcome) => setStatus(STATUS[outcome]),
        // A draft of an earlier starter code stays recorded as such while it is edited.
        writtenAgainst: stored?.staleStarter ? stored.starter : undefined,
      }),
    };
  });
  const [status, setStatus] = useState<DraftStatus>(initialCode === starterCode ? 'none' : 'saved');
  const [staleStarter, setStaleStarter] = useState(initiallyStale);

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
    /** Whether the restored draft was written against an earlier starter code. */
    staleStarter,
    /** The member edited the code. */
    edit: saver.schedule,
    /** The editor's code was replaced as a whole: it becomes the draft at once. */
    replace: saver.saveNow,
    /** Back to the starter code: the stored draft is removed. */
    reset: () => {
      setStaleStarter(false);
      saver.reset();
    },
    /** The member dismissed the note about the starter code: `code` is saved as a draft of the current one. */
    dismissStale: (code: string) => {
      setStaleStarter(false);
      saver.acknowledgeStarter();
      saver.saveNow(code);
    },
  };
}
