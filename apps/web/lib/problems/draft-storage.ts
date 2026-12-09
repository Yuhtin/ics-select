import { SUBMISSION_CODE_MAX_LENGTH } from '@ics-select/shared';

/**
 * Drafts of the code a member is writing, kept in the browser: one entry per
 * member, problem and language. Every function here answers normally when the
 * storage is missing, full or holds something else under a draft key.
 */

/** The part of the Web Storage API the drafts use. */
export type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** Whose draft, of which problem, in which language. */
export type DraftScope = { memberId: string; slug: string; language: string };

/** What a save did: stored the code, removed the entry, or left the storage as it was. */
export type SaveOutcome = 'saved' | 'cleared' | 'too-long' | 'failed';

// The version changes when the stored shape does; entries of another version are left alone.
export const DRAFT_KEY_PREFIX = 'ics:problem-draft:v1:';
/** Drafts kept in one browser; saving one more drops the least recently edited. */
export const MAX_DRAFTS = 30;
/** How long after the last keystroke a draft is written. */
export const DRAFT_SAVE_DELAY_MS = 400;

type Entry = { code: string; at: number };

const memberPrefix = (memberId: string) => `${DRAFT_KEY_PREFIX}${encodeURIComponent(memberId)}:`;

// Each part is encoded, so a separator inside an id cannot make two scopes share a key.
export function draftKey({ memberId, slug, language }: DraftScope): string {
  return `${memberPrefix(memberId)}${encodeURIComponent(slug)}:${encodeURIComponent(language)}`;
}

/** The browser's local storage, or null where it cannot be reached. */
export function browserDraftStorage(): DraftStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function parse(raw: string | null): Entry | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { code, at } = value as Record<string, unknown>;
    return typeof code === 'string' && typeof at === 'number' && Number.isFinite(at) ? { code, at } : null;
  } catch {
    return null;
  }
}

function draftKeys(storage: DraftStorage, prefix = DRAFT_KEY_PREFIX): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key?.startsWith(prefix)) keys.push(key);
  }
  return keys;
}

/** Keys of the stored drafts other than `except`, least recently edited first. Unreadable entries are removed. */
function oldestFirst(storage: DraftStorage, except: string): string[] {
  const dated: { key: string; at: number }[] = [];
  for (const key of draftKeys(storage)) {
    if (key === except) continue;
    const entry = parse(storage.getItem(key));
    if (entry) dated.push({ key, at: entry.at });
    else storage.removeItem(key);
  }
  return dated.sort((a, b) => a.at - b.at).map((d) => d.key);
}

/**
 * The stored draft of this scope, or null when there is none. A draft equal to
 * the starter code is no draft; an unreadable entry is removed.
 */
export function readDraft(storage: DraftStorage | null, scope: DraftScope | null, starterCode: string): string | null {
  if (!storage || !scope) return null;
  try {
    const key = draftKey(scope);
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const entry = parse(raw);
    if (!entry || entry.code === starterCode || entry.code.length > SUBMISSION_CODE_MAX_LENGTH) {
      storage.removeItem(key);
      return null;
    }
    return entry.code;
  } catch {
    return null;
  }
}

/**
 * Stores `code` as the draft of this scope. The starter code removes the entry
 * instead; code longer than a submission can hold is not stored and the entry
 * stays as it was. When the storage is full, the least recently edited drafts
 * make room.
 */
export function saveDraft(
  storage: DraftStorage | null,
  scope: DraftScope | null,
  code: string,
  starterCode: string,
  now: number = Date.now(),
): SaveOutcome {
  if (code === starterCode) {
    clearDraft(storage, scope);
    return 'cleared';
  }
  if (code.length > SUBMISSION_CODE_MAX_LENGTH) return 'too-long';
  if (!storage || !scope) return 'failed';
  try {
    const key = draftKey(scope);
    const value = JSON.stringify({ code, at: now } satisfies Entry);
    const others = oldestFirst(storage, key);
    // This draft counts toward the cap.
    while (others.length > MAX_DRAFTS - 1) storage.removeItem(others.shift()!);
    for (;;) {
      try {
        storage.setItem(key, value);
        return 'saved';
      } catch {
        const oldest = others.shift();
        if (oldest === undefined) return 'failed';
        storage.removeItem(oldest);
      }
    }
  } catch {
    return 'failed';
  }
}

export function clearDraft(storage: DraftStorage | null, scope: DraftScope | null): void {
  if (!storage || !scope) return;
  try {
    storage.removeItem(draftKey(scope));
  } catch {
    // Nothing to remove from a storage that cannot be reached.
  }
}

/** Removes every draft of one member. */
export function clearMemberDrafts(storage: DraftStorage | null, memberId: string): void {
  if (!storage) return;
  try {
    for (const key of draftKeys(storage, memberPrefix(memberId))) storage.removeItem(key);
  } catch {
    // Same as clearDraft.
  }
}

export interface DraftSaver {
  /** Saves `code` once no other edit arrives for the delay. */
  schedule(code: string): void;
  /** Saves the pending edit now, if there is one. */
  flush(): void;
  /** Saves `code` now, in place of any pending edit. */
  saveNow(code: string): void;
  /** Drops any pending edit and removes the stored draft. */
  reset(): void;
}

interface DraftSaverOptions {
  storage: DraftStorage | null;
  scope: DraftScope | null;
  starterCode: string;
  delayMs?: number;
  /** Called after every write with what it did. */
  onOutcome?: (outcome: SaveOutcome) => void;
}

/** Writes a scope's draft some time after the last edit, or at once when asked. */
export function createDraftSaver({
  storage, scope, starterCode, delayMs = DRAFT_SAVE_DELAY_MS, onOutcome,
}: DraftSaverOptions): DraftSaver {
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pending = null;
  };
  const write = (code: string) => onOutcome?.(saveDraft(storage, scope, code, starterCode));
  const flush = () => {
    const code = pending;
    cancel();
    if (code !== null) write(code);
  };

  return {
    schedule(code) {
      if (timer !== null) clearTimeout(timer);
      pending = code;
      timer = setTimeout(flush, delayMs);
    },
    flush,
    saveNow(code) {
      cancel();
      write(code);
    },
    reset() {
      cancel();
      clearDraft(storage, scope);
      onOutcome?.('cleared');
    },
  };
}
