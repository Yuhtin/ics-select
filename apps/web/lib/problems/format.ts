import type { JsonValue, ProblemParam } from '@ics-select/shared';

/** Renders a JSON value as a Python literal: `[1, 2]`, `True`, `None`, `"abc"`. */
export function formatValue(v: JsonValue | undefined): string {
  if (v === null || v === undefined) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(formatValue).join(', ')}]`;
  return `{${Object.entries(v)
    .map(([k, x]) => `${JSON.stringify(k)}: ${formatValue(x)}`)
    .join(', ')}}`;
}

/** `nums = [2, 7, 11, 15], target = 9` — one `name = value` per declared param. */
export function formatArgs(params: ProblemParam[], args: JsonValue[]): string {
  return args.map((a, i) => `${params[i]?.name ?? `arg${i + 1}`} = ${formatValue(a)}`).join(', ');
}
