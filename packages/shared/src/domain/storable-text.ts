// Text that a database text or JSON column accepts: no U+0000 and no
// unpaired surrogate. Python strings can hold both, so values produced by
// the member's code are normalized before they are stored.

import type { JsonValue } from './judge.js';

const REPLACEMENT = '�';

const isHigh = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLow = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** Index of the first code unit that is U+0000 or an unpaired surrogate, or -1. */
function firstUnstorable(text: string): number {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0) return i;
    if (isHigh(code)) {
      if (i + 1 < text.length && isLow(text.charCodeAt(i + 1))) i += 1;
      else return i;
    } else if (isLow(code)) {
      return i;
    }
  }
  return -1;
}

export function isStorableText(text: string): boolean {
  return firstUnstorable(text) === -1;
}

/** `text` with every U+0000 and unpaired surrogate replaced by U+FFFD. */
export function toStorableText(text: string): string {
  const first = firstUnstorable(text);
  if (first === -1) return text;
  let out = text.slice(0, first);
  for (let i = first; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 0) {
      out += REPLACEMENT;
    } else if (isHigh(code)) {
      if (i + 1 < text.length && isLow(text.charCodeAt(i + 1))) {
        out += text.charAt(i) + text.charAt(i + 1);
        i += 1;
      } else {
        out += REPLACEMENT;
      }
    } else if (isLow(code)) {
      out += REPLACEMENT;
    } else {
      out += text.charAt(i);
    }
  }
  return out;
}

/** Whether every string and object key inside the value is storable text. */
export function isStorableJson(value: JsonValue): boolean {
  if (typeof value === 'string') return isStorableText(value);
  if (Array.isArray(value)) return value.every(isStorableJson);
  if (typeof value === 'object' && value !== null) {
    return Object.keys(value).every((key) => isStorableText(key) && isStorableJson(value[key] as JsonValue));
  }
  return true;
}

/** The value with every string and object key made storable. Keys that become equal keep the last entry. */
export function toStorableJson(value: JsonValue): JsonValue {
  if (typeof value === 'string') return toStorableText(value);
  if (Array.isArray(value)) return value.map(toStorableJson);
  if (typeof value === 'object' && value !== null) {
    // fromEntries defines own properties, whatever the key is called.
    return Object.fromEntries(
      Object.keys(value).map((key) => [toStorableText(key), toStorableJson(value[key] as JsonValue)]),
    );
  }
  return value;
}
