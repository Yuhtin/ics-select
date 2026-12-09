import type { JsonValue } from './judge.js';

export interface JsonBounds {
  /** Deepest allowed nesting. A scalar is depth 0, `[1]` is depth 1. */
  maxDepth: number;
  /** Upper limit for the approximate length of the value serialized as JSON. */
  maxSize: number;
}

function isPlainObject(v: object): v is Record<string, unknown> {
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}

/**
 * True when `value` is a plain JSON value (null, boolean, finite number,
 * string, array, plain object with string keys) whose nesting and serialized
 * size stay within `bounds`. The walk stops as soon as a bound is crossed.
 */
export function isBoundedJson(value: unknown, bounds: JsonBounds): value is JsonValue {
  let budget = bounds.maxSize;

  const spend = (n: number): boolean => {
    budget -= n;
    return budget >= 0;
  };

  const walk = (v: unknown, depth: number): boolean => {
    if (v === null) return spend(4);
    switch (typeof v) {
      case 'boolean':
        return spend(5);
      case 'number':
        return Number.isFinite(v) && spend(String(v).length);
      case 'string':
        return spend(v.length + 2);
      case 'object':
        break;
      default:
        return false;
    }
    if (depth >= bounds.maxDepth || !spend(2)) return false;
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i += 1) {
        // A hole in a sparse array is not a JSON value.
        if (!(i in v) || !spend(1) || !walk(v[i], depth + 1)) return false;
      }
      return true;
    }
    if (!isPlainObject(v as object)) return false;
    // Keys are visited one at a time, so the budget ends the walk before a
    // very wide object is listed in full.
    for (const key in v as Record<string, unknown>) {
      if (!Object.prototype.hasOwnProperty.call(v, key)) continue;
      if (!spend(key.length + 4) || !walk((v as Record<string, unknown>)[key], depth + 1)) return false;
    }
    return true;
  };

  return walk(value, 0);
}
