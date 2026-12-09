import type { JsonValue, ProblemParam } from '@ics-select/shared';

/** Longest text a result panel shows for one input, expected output or output. */
export const DISPLAY_MAX_LENGTH = 400;
export const TRUNCATED_MARK = ' … (truncated)';

/** Collects text up to a length; `add` returns false once the limit is crossed. */
class Writer {
  private parts: string[] = [];
  private length = 0;
  constructor(private readonly limit: number) {}

  add(text: string): boolean {
    this.parts.push(text);
    this.length += text.length;
    return this.length <= this.limit;
  }

  get truncated(): boolean {
    return this.length > this.limit;
  }

  toString(): string {
    const text = this.parts.join('');
    return this.truncated ? text.slice(0, this.limit) + TRUNCATED_MARK : text;
  }
}

/** Writes the Python literal of a value, stopping as soon as the writer is full. */
function write(v: JsonValue | undefined, out: Writer): boolean {
  if (v === null || v === undefined) return out.add('None');
  if (v === true) return out.add('True');
  if (v === false) return out.add('False');
  if (typeof v === 'number') return out.add(String(v));
  if (typeof v === 'string') return out.add(JSON.stringify(v));
  if (Array.isArray(v)) {
    if (!out.add('[')) return false;
    for (let i = 0; i < v.length; i += 1) {
      if (i > 0 && !out.add(', ')) return false;
      if (!write(v[i], out)) return false;
    }
    return out.add(']');
  }
  if (!out.add('{')) return false;
  let first = true;
  for (const key of Object.keys(v)) {
    if (!first && !out.add(', ')) return false;
    first = false;
    if (!out.add(`${JSON.stringify(key)}: `) || !write(v[key], out)) return false;
  }
  return out.add('}');
}

function writeArgs(params: ProblemParam[], args: JsonValue[], out: Writer): boolean {
  for (let i = 0; i < args.length; i += 1) {
    if (i > 0 && !out.add(', ')) return false;
    if (!out.add(`${params[i]?.name ?? `arg${i + 1}`} = `) || !write(args[i], out)) return false;
  }
  return true;
}

/** Renders a JSON value as a Python literal: `[1, 2]`, `True`, `None`, `"abc"`. */
export function formatValue(v: JsonValue | undefined): string {
  const out = new Writer(Infinity);
  write(v, out);
  return out.toString();
}

/** `nums = [2, 7, 11, 15], target = 9` — one `name = value` per declared param. */
export function formatArgs(params: ProblemParam[], args: JsonValue[]): string {
  const out = new Writer(Infinity);
  writeArgs(params, args, out);
  return out.toString();
}

/**
 * `formatValue` for a result panel: at most `limit` characters followed by a
 * truncation mark. The rest of the value is never turned into text.
 */
export function displayValue(v: JsonValue | undefined, limit = DISPLAY_MAX_LENGTH): string {
  const out = new Writer(limit);
  write(v, out);
  return out.toString();
}

/** `formatArgs` for a result panel, truncated like `displayValue`. */
export function displayArgs(params: ProblemParam[], args: JsonValue[], limit = DISPLAY_MAX_LENGTH): string {
  const out = new Writer(limit);
  writeArgs(params, args, out);
  return out.toString();
}

/** Longest interpreter message a result panel shows. */
export const DISPLAY_MESSAGE_MAX_LENGTH = 4_000;

/** A message for a result panel, cut at `limit` characters with the truncation mark. */
export function displayText(text: string, limit = DISPLAY_MESSAGE_MAX_LENGTH): string {
  return text.length > limit ? text.slice(0, limit) + TRUNCATED_MARK : text;
}
