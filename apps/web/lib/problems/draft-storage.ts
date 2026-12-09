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

/**
 * What a save did. `saved`: the code is stored. `cleared`: the code is the
 * starter code, so this editor has no draft to keep. `too-long` and `failed`:
 * the storage was left as it was.
 */
export type SaveOutcome = 'saved' | 'cleared' | 'too-long' | 'failed';

/** A draft read from the storage. */
export type StoredDraft = {
  code: string;
  /** When it was written, in epoch milliseconds. */
  at: number;
  /** Whether it was written against a starter code other than the current one. */
  staleStarter: boolean;
  /** Fingerprint of the starter code it was written against, when recorded. */
  starter?: string;
};

// The version changes when the stored shape does; entries of another version are left alone.
export const DRAFT_KEY_PREFIX = 'ics:problem-draft:v1:';
/** Drafts kept in one browser; saving one more drops the least recently edited. */
export const MAX_DRAFTS = 30;
/** Drafts a single save may remove to fit in a full storage. */
export const MAX_EVICTIONS = 3;
/** How long after the last keystroke a draft is written. */
export const DRAFT_SAVE_DELAY_MS = 400;

// `starter` identifies the starter code the draft was written against; entries
// written before it existed have none and count as current.
type Entry = { code: string; at: number; starter?: string };

/** Custom cases are kept beside the drafts, under the same scope: see custom-case.ts. */
export const CUSTOM_CASE_KEY_PREFIX = 'ics:problem-custom-case:v1:';
// Everything this feature keeps for a member in the browser.
const MEMBER_KEY_PREFIXES = [DRAFT_KEY_PREFIX, CUSTOM_CASE_KEY_PREFIX];

const memberPrefix = (prefix: string, memberId: string) => `${prefix}${encodeURIComponent(memberId)}:`;

/** The key of a scope under a prefix. Each part is encoded, so a separator inside an id cannot make two scopes share a key. */
export function scopedKey(prefix: string, { memberId, slug, language }: DraftScope): string {
  return `${memberPrefix(prefix, memberId)}${encodeURIComponent(slug)}:${encodeURIComponent(language)}`;
}

export function draftKey(scope: DraftScope): string {
  return scopedKey(DRAFT_KEY_PREFIX, scope);
}

/** A short fingerprint of a starter code (32-bit FNV-1a), stored with each draft. */
export function starterMark(starterCode: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < starterCode.length; i += 1) {
    hash = Math.imul(hash ^ starterCode.charCodeAt(i), 0x01000193);
  }
  return (hash >>> 0).toString(16);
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
    const { code, at, starter } = value as Record<string, unknown>;
    if (typeof code !== 'string' || typeof at !== 'number' || !Number.isFinite(at)) return null;
    return typeof starter === 'string' ? { code, at, starter } : { code, at };
  } catch {
    return null;
  }
}

/** The stored keys that start with `prefix`. */
export function draftKeys(storage: DraftStorage, prefix = DRAFT_KEY_PREFIX): string[] {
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
export function readDraft(
  storage: DraftStorage | null,
  scope: DraftScope | null,
  starterCode: string,
): StoredDraft | null {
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
    const staleStarter = entry.starter !== undefined && entry.starter !== starterMark(starterCode);
    return { code: entry.code, at: entry.at, staleStarter, starter: entry.starter };
  } catch {
    return null;
  }
}

type Removed = { key: string; raw: string };

/**
 * Removes the least recently edited of `others` until `needed` characters are
 * free, and answers what it removed. Removes nothing, and answers null, when
 * that would take more than MAX_EVICTIONS drafts or the storage takes no writes.
 */
function makeRoom(storage: DraftStorage, others: string[], needed: number): Removed[] | null {
  const picked: Removed[] = [];
  let freed = 0;
  for (const key of others.slice(0, MAX_EVICTIONS)) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    picked.push({ key, raw });
    freed += key.length + raw.length;
    if (freed >= needed) break;
  }
  if (picked.length === 0 || freed < needed) return null;
  try {
    // Writing back what is already there takes no room: a storage that refuses
    // it refuses every write, and removing drafts would not help.
    storage.setItem(picked[0].key, picked[0].raw);
  } catch {
    return null;
  }
  for (const { key } of picked) storage.removeItem(key);
  return picked;
}

function putBack(storage: DraftStorage, removed: Removed[]): void {
  for (const { key, raw } of removed) {
    try {
      storage.setItem(key, raw);
    } catch {
      // The others are still tried.
    }
  }
}

export interface SaveOptions {
  /** The time recorded with the draft. */
  now?: number;
  /**
   * When this editor last loaded or wrote the draft. A stored draft newer than
   * that came from another tab, and is not removed because this editor holds
   * the starter code.
   */
  since?: number;
  /** Fingerprint of the starter code the draft was written against; the current one by default. */
  starter?: string;
}

/**
 * Stores `code` as the draft of this scope. The starter code removes the entry
 * instead; code longer than a submission can hold is not stored and the entry
 * stays as it was. When the storage is full, a few of the least recently
 * edited drafts make room, and only when that is enough for the write.
 */
export function saveDraft(
  storage: DraftStorage | null,
  scope: DraftScope | null,
  code: string,
  starterCode: string,
  { now = Date.now(), since, starter = starterMark(starterCode) }: SaveOptions = {},
): SaveOutcome {
  if (code === starterCode) {
    if (!storage || !scope) return 'cleared';
    try {
      const key = draftKey(scope);
      const entry = since === undefined ? null : parse(storage.getItem(key));
      if (entry && since !== undefined && entry.at > since) return 'cleared';
      storage.removeItem(key);
      return 'cleared';
    } catch {
      return 'failed';
    }
  }
  if (code.length > SUBMISSION_CODE_MAX_LENGTH) return 'too-long';
  if (!storage || !scope) return 'failed';
  try {
    const key = draftKey(scope);
    const value = JSON.stringify({ code, at: now, starter } satisfies Entry);
    const others = oldestFirst(storage, key);
    try {
      storage.setItem(key, value);
    } catch {
      const removed = makeRoom(storage, others, key.length + value.length);
      if (!removed) return 'failed';
      try {
        storage.setItem(key, value);
      } catch {
        putBack(storage, removed);
        return 'failed';
      }
      others.splice(0, removed.length);
    }
    // This draft counts toward the cap.
    while (others.length > MAX_DRAFTS - 1) storage.removeItem(others.shift()!);
    return 'saved';
  } catch {
    return 'failed';
  }
}

/** Removes the draft of this scope. False when the storage refused. */
export function clearDraft(storage: DraftStorage | null, scope: DraftScope | null): boolean {
  if (!storage || !scope) return true;
  try {
    storage.removeItem(draftKey(scope));
    return true;
  } catch {
    return false;
  }
}

/** Removes every draft and custom case of one member. */
export function clearMemberDrafts(storage: DraftStorage | null, memberId: string): void {
  if (!storage) return;
  try {
    for (const prefix of MEMBER_KEY_PREFIXES) {
      for (const key of draftKeys(storage, memberPrefix(prefix, memberId))) storage.removeItem(key);
    }
  } catch {
    // Nothing to remove from a storage that cannot be reached.
  }
}

// Savers holding an edit that is not written yet.
const pendingSavers = new Set<{ memberId: string | null; cancel: () => void }>();

/**
 * Removes every draft and custom case of one member and drops the edits of
 * theirs that are still waiting to be written, so none of them is stored
 * afterwards.
 */
export function discardMemberDrafts(storage: DraftStorage | null, memberId: string): void {
  for (const saver of [...pendingSavers]) {
    if (saver.memberId === memberId) saver.cancel();
  }
  clearMemberDrafts(storage, memberId);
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
  /** Drops any pending edit without saving it. */
  cancel(): void;
  /** From now on the draft is recorded as written against the current starter code. */
  acknowledgeStarter(): void;
}

interface DraftSaverOptions {
  storage: DraftStorage | null;
  scope: DraftScope | null;
  starterCode: string;
  delayMs?: number;
  /** Called after every write with what it did. */
  onOutcome?: (outcome: SaveOutcome) => void;
  /** Fingerprint of the starter code the loaded draft was written against, when it is not the current one. */
  writtenAgainst?: string;
  now?: () => number;
}

/** Writes a scope's draft some time after the last edit, or at once when asked. */
export function createDraftSaver({
  storage, scope, starterCode, delayMs = DRAFT_SAVE_DELAY_MS, onOutcome, writtenAgainst, now = Date.now,
}: DraftSaverOptions): DraftSaver {
  let pending: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let starter = writtenAgainst ?? starterMark(starterCode);
  // When this saver last loaded or wrote the draft.
  let lastAt = now();

  const handle = { memberId: scope?.memberId ?? null, cancel: () => cancel() };
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    pending = null;
    pendingSavers.delete(handle);
  };
  const write = (code: string) => {
    const at = now();
    const outcome = saveDraft(storage, scope, code, starterCode, { now: at, since: lastAt, starter });
    if (outcome === 'saved') lastAt = at;
    onOutcome?.(outcome);
  };
  const flush = () => {
    const code = pending;
    cancel();
    if (code !== null) write(code);
  };

  return {
    schedule(code) {
      if (timer !== null) clearTimeout(timer);
      pending = code;
      pendingSavers.add(handle);
      timer = setTimeout(flush, delayMs);
    },
    flush,
    saveNow(code) {
      cancel();
      write(code);
    },
    reset() {
      cancel();
      starter = starterMark(starterCode);
      lastAt = now();
      const cleared = clearDraft(storage, scope);
      onOutcome?.(cleared ? 'cleared' : 'failed');
    },
    cancel,
    acknowledgeStarter() {
      starter = starterMark(starterCode);
    },
  };
}
