import { isBoundedJson, type JsonBounds, type JsonValue, type ProblemParam } from '@ics-select/shared';
import { CUSTOM_CASE_KEY_PREFIX, draftKeys, scopedKey, type DraftScope, type DraftStorage } from './draft-storage';

/**
 * The member's own test case for Run: one JSON value per parameter of the
 * problem. It has no expected output. What is typed is kept in the browser
 * under the same scope as the code draft: member, problem and language.
 */

/** Most characters the fields of a custom case hold together. */
export const CUSTOM_CASE_MAX_LENGTH = 10_000;
/** Limits of one parsed argument. The size is never reached by text within CUSTOM_CASE_MAX_LENGTH. */
export const CUSTOM_CASE_BOUNDS: JsonBounds = { maxDepth: 32, maxSize: CUSTOM_CASE_MAX_LENGTH * 2 };
/** Custom cases kept in one browser; saving one more drops the least recently edited. */
export const MAX_CUSTOM_CASES = 30;

export const CUSTOM_CASE_MESSAGES = {
  empty: 'Enter a value.',
  notJson: 'Not valid JSON. Write lists as [1, 2], text as "abc", and true, false or null.',
  number: 'This number is too large.',
  integer: 'Integers must be between -9007199254740991 and 9007199254740991.',
  nested: 'This value is too deeply nested.',
  tooLong: `A custom case holds at most ${CUSTOM_CASE_MAX_LENGTH.toLocaleString('en-US')} characters.`,
} as const;

export type CustomCaseParse =
  | { ok: true; args: JsonValue[] }
  | {
      ok: false;
      /** One entry per field: what is wrong with it, or null. */
      errors: (string | null)[];
      /** What is wrong with the case as a whole, or null. */
      general: string | null;
    };

/** Whether a parsed value holds a number outside the float range. Walks without recursion: the value may be deep. */
function hasNonFinite(value: unknown): boolean {
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const v = pending.pop();
    if (typeof v === 'number' && !Number.isFinite(v)) return true;
    if (typeof v === 'object' && v !== null) {
      for (const item of Array.isArray(v) ? v : Object.values(v)) pending.push(item);
    }
  }
  return false;
}

/** Whether a value within CUSTOM_CASE_BOUNDS holds an integer that a float does not represent exactly. */
function hasUnsafeInteger(value: JsonValue): boolean {
  if (typeof value === 'number') return Number.isInteger(value) && !Number.isSafeInteger(value);
  if (typeof value !== 'object' || value === null) return false;
  return (Array.isArray(value) ? value : Object.values(value)).some(hasUnsafeInteger);
}

function parseField(text: string): { value: JsonValue } | { error: string } {
  if (text.trim() === '') return { error: CUSTOM_CASE_MESSAGES.empty };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: CUSTOM_CASE_MESSAGES.notJson };
  }
  // JSON.parse reads a number past the float range as Infinity, which is not a JSON value.
  if (hasNonFinite(parsed)) return { error: CUSTOM_CASE_MESSAGES.number };
  if (!isBoundedJson(parsed, CUSTOM_CASE_BOUNDS)) return { error: CUSTOM_CASE_MESSAGES.nested };
  return hasUnsafeInteger(parsed) ? { error: CUSTOM_CASE_MESSAGES.integer } : { value: parsed };
}

const totalLength = (inputs: ReadonlyArray<string>) => inputs.reduce((sum, text) => sum + text.length, 0);

/**
 * Reads what the member typed as the arguments of one call: `inputs[i]` is the
 * JSON text of the i-th parameter. Nothing is accepted unless every field is.
 */
export function parseCustomCase(params: ReadonlyArray<ProblemParam>, inputs: ReadonlyArray<string>): CustomCaseParse {
  const none = inputs.map(() => null);
  if (inputs.length !== params.length) {
    const count = `${params.length} ${params.length === 1 ? 'argument' : 'arguments'}`;
    return { ok: false, errors: none, general: `This problem takes ${count}.` };
  }
  if (totalLength(inputs) > CUSTOM_CASE_MAX_LENGTH) {
    return { ok: false, errors: none, general: CUSTOM_CASE_MESSAGES.tooLong };
  }
  const fields = inputs.map(parseField);
  const args: JsonValue[] = [];
  for (const field of fields) if ('value' in field) args.push(field.value);
  if (args.length === fields.length) return { ok: true, args };
  return { ok: false, errors: fields.map((f) => ('error' in f ? f.error : null)), general: null };
}

/** What the member typed, and whether the case takes part in Run. */
export type CustomCaseDraft = { enabled: boolean; inputs: string[] };

type Entry = CustomCaseDraft & { at: number };

export const emptyCustomCase = (paramCount: number): CustomCaseDraft => ({
  enabled: false,
  inputs: Array.from({ length: paramCount }, () => ''),
});

const isBlank = (draft: CustomCaseDraft) => !draft.enabled && draft.inputs.every((text) => text === '');

function parseEntry(raw: string | null): Entry | null {
  if (raw === null) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { enabled, inputs, at } = value as Record<string, unknown>;
    if (typeof enabled !== 'boolean' || typeof at !== 'number' || !Number.isFinite(at)) return null;
    if (!Array.isArray(inputs) || !inputs.every((text): text is string => typeof text === 'string')) return null;
    return { enabled, inputs, at };
  } catch {
    return null;
  }
}

/**
 * The stored custom case of this scope, or null when there is none. An entry
 * written for another number of parameters, longer than a case can be, or
 * unreadable is removed.
 */
export function readCustomCase(
  storage: DraftStorage | null,
  scope: DraftScope | null,
  paramCount: number,
): CustomCaseDraft | null {
  if (!storage || !scope) return null;
  try {
    const key = scopedKey(CUSTOM_CASE_KEY_PREFIX, scope);
    const raw = storage.getItem(key);
    if (raw === null) return null;
    const entry = parseEntry(raw);
    if (!entry || entry.inputs.length !== paramCount || totalLength(entry.inputs) > CUSTOM_CASE_MAX_LENGTH) {
      storage.removeItem(key);
      return null;
    }
    return { enabled: entry.enabled, inputs: entry.inputs };
  } catch {
    return null;
  }
}

/**
 * Stores the custom case of this scope. One that is not in use and has
 * nothing typed removes the entry instead. False when it was not stored: it
 * is longer than a case can be, or the storage refused.
 */
export function saveCustomCase(
  storage: DraftStorage | null,
  scope: DraftScope | null,
  draft: CustomCaseDraft,
  now = Date.now(),
): boolean {
  if (!storage || !scope) return false;
  try {
    const key = scopedKey(CUSTOM_CASE_KEY_PREFIX, scope);
    if (isBlank(draft)) {
      storage.removeItem(key);
      return true;
    }
    if (totalLength(draft.inputs) > CUSTOM_CASE_MAX_LENGTH) return false;
    if (storage.getItem(key) === null) makeRoomForOneMore(storage);
    storage.setItem(key, JSON.stringify({ enabled: draft.enabled, inputs: draft.inputs, at: now } satisfies Entry));
    return true;
  } catch {
    return false;
  }
}

/** Keeps the stored custom cases under the cap, dropping the least recently edited and any unreadable one. */
function makeRoomForOneMore(storage: DraftStorage): void {
  const dated: { key: string; at: number }[] = [];
  for (const key of draftKeys(storage, CUSTOM_CASE_KEY_PREFIX)) {
    const entry = parseEntry(storage.getItem(key));
    if (entry) dated.push({ key, at: entry.at });
    else storage.removeItem(key);
  }
  dated.sort((a, b) => a.at - b.at);
  while (dated.length > MAX_CUSTOM_CASES - 1) storage.removeItem(dated.shift()!.key);
}
