import {
  COMPARISON_MODES,
  FORBIDDEN_CONSTRUCT_KINDS,
  PYTHON_OPERATOR_NAMES,
  isStorableText,
  parseProblemConstraints,
  type ComparisonMode,
  type JsonValue,
  type ProblemConstraints,
  type ProblemParam,
} from '@ics-select/shared';
import { catalogIssues, type ProblemCatalogEntry } from './problem-catalog';
import { isProblemSlug } from './route-params';

export type ProblemCaseSeed = { args: JsonValue[]; expected: JsonValue };

/**
 * One coding problem, authored as a versioned file. The seed upserts it by
 * `slug`. Statement, hints and explanation are pt-BR; identifiers are English.
 */
export type ProblemSeed = {
  slug: string;
  title: string;
  // The LibraryItem this problem corresponds to, matched on title and url.
  // Linked when the item exists in the database; left unlinked otherwise.
  libraryItem: { title: string; url: string } | null;
  // Markdown subset rendered by the problem page: paragraphs, `- ` bullets,
  // `## ` headings and inline `code`.
  statement: string;
  functionName: string;
  params: ProblemParam[];
  returnType: string;
  starterCode: string;
  comparison: ComparisonMode;
  // Rules enforced besides the output: forbidden code constructs (each with
  // the English message shown to the member) and params the function must
  // leave unchanged. Omitted when the problem has none.
  constraints?: ProblemConstraints;
  harness: 'FUNCTION';
  wave: number;
  hints: string[];
  solutionCode: string;
  solutionExplanation: string;
  // Shown in the statement and used by Run.
  examples: ProblemCaseSeed[];
  // Remaining cases of the full battery.
  battery: ProblemCaseSeed[];
};

/**
 * Path of the first integer outside the JS safe-integer range inside a case
 * value, or null. Such integers lose precision when the value travels as
 * JSON between the database, the page and the interpreter.
 */
export function findUnsafeInteger(value: unknown, path = ''): string | null {
  if (typeof value === 'number') {
    return Number.isInteger(value) && !Number.isSafeInteger(value) ? path || '(root)' : null;
  }
  if (Array.isArray(value)) {
    for (const [i, item] of value.entries()) {
      const found = findUnsafeInteger(item, `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) {
      const found = findUnsafeInteger(item, `${path}.${key}`);
      if (found) return found;
    }
  }
  return null;
}

// Deepest nesting of a case value: a scalar is level 0, `[1]` is level 1.
export const CASE_VALUE_MAX_DEPTH = 64;

export const NOT_JSON = 'is not a JSON value (null, boolean, finite number, string, list or object)';
export const NOT_STORABLE_TEXT = 'contains U+0000 or an unpaired surrogate, which the database cannot store';
export const NOT_STORABLE_KEY = 'has a key that contains U+0000 or an unpaired surrogate, which the database cannot store';
export const TOO_DEEP = `is nested deeper than ${CASE_VALUE_MAX_DEPTH} levels or contains itself`;

/**
 * The first reason a case value cannot be stored and sent as JSON, with the
 * path of the offending part, or null when the value is sound:
 * - something JSON cannot carry (undefined, NaN, an infinity, a function, a
 *   Date, a hole in a list...);
 * - a string or an object key with U+0000 or an unpaired surrogate;
 * - nesting beyond CASE_VALUE_MAX_DEPTH, reported for the whole value. A
 *   value that contains itself never ends, so it is reported the same way.
 */
export function findCaseValueIssue(value: unknown): { path: string; message: string } | null {
  const walk = (v: unknown, path: string, depth: number): { path: string; message: string } | null => {
    const here = path || '(root)';
    if (v === null || typeof v === 'boolean') return null;
    if (typeof v === 'string') return isStorableText(v) ? null : { path: here, message: NOT_STORABLE_TEXT };
    if (typeof v === 'number') return Number.isFinite(v) ? null : { path: here, message: NOT_JSON };
    if (typeof v !== 'object') return { path: here, message: NOT_JSON };
    if (depth >= CASE_VALUE_MAX_DEPTH) return { path: '(root)', message: TOO_DEEP };
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i += 1) {
        if (!(i in v)) return { path: `${path}[${i}]`, message: NOT_JSON };
        const found = walk(v[i], `${path}[${i}]`, depth + 1);
        if (found) return found;
      }
      return null;
    }
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return { path: here, message: NOT_JSON };
    for (const [key, item] of Object.entries(v)) {
      if (!isStorableText(key)) return { path: here, message: NOT_STORABLE_KEY };
      const found = walk(item, `${path}.${key}`, depth + 1);
      if (found) return found;
    }
    return null;
  };
  return walk(value, '', 0);
}

/** Something wrong with a problem file: which problem, which field, what. */
export type ProblemIssue = {
  slug: string;
  field: string;
  message: string;
  // An error stops the seed and fails the validation command; a warning is
  // only reported.
  severity: 'error' | 'warning';
};

export const formatProblemIssue = (i: ProblemIssue): string => `${i.slug}: ${i.field}: ${i.message}`;

export const MIN_EXAMPLES = 2;
export const MIN_BATTERY_CASES = 8;
export const MAX_HINTS = 5;
// Upper limit for all the cases of one problem serialized as JSON, in bytes:
// the body of `GET /problems/:slug/cases`, which the page downloads whole and
// keeps in memory for a Submit.
export const PROBLEM_CASES_MAX_BYTES = 2_000_000;

const PYTHON_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const PYTHON_KEYWORDS = new Set([
  'False', 'None', 'True', 'and', 'as', 'assert', 'async', 'await', 'break', 'class', 'continue', 'def', 'del',
  'elif', 'else', 'except', 'finally', 'for', 'from', 'global', 'if', 'import', 'in', 'is', 'lambda', 'nonlocal',
  'not', 'or', 'pass', 'raise', 'return', 'try', 'while', 'with', 'yield',
]);

export const isPythonIdentifier = (name: unknown): name is string =>
  typeof name === 'string' && PYTHON_IDENTIFIER.test(name) && !PYTHON_KEYWORDS.has(name);

/**
 * `code` with every comment and every string literal (single, double or
 * triple quoted, with or without a prefix) replaced by spaces. Line breaks
 * and columns stay where they were, so what is left is only code.
 */
export function stripPythonCommentsAndStrings(code: string): string {
  let out = '';
  let i = 0;
  const blank = (to: number) => {
    for (; i < to; i += 1) out += code[i] === '\n' ? '\n' : ' ';
  };
  while (i < code.length) {
    const ch = code[i];
    if (ch === '#') {
      const lineEnd = code.indexOf('\n', i);
      blank(lineEnd < 0 ? code.length : lineEnd);
    } else if (ch === '"' || ch === "'") {
      const quote = code.startsWith(ch.repeat(3), i) ? ch.repeat(3) : ch;
      let j = i + quote.length;
      while (j < code.length && !code.startsWith(quote, j)) {
        // A single-quoted literal ends with its line at the latest.
        if (quote.length === 1 && code[j] === '\n') break;
        // The character after a backslash never closes the literal.
        j += code[j] === '\\' ? 2 : 1;
      }
      blank(Math.min(code.length, code.startsWith(quote, j) ? j + quote.length : j));
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Parameter names, in order, of the top-level `def <functionName>(...)` in
 * `code`, or null when the code has no such definition. Only a `def` that
 * starts a line at column 0 counts: text inside a comment or a string and a
 * function nested in another one do not. Annotations and defaults are left
 * out; the `/` and `*` markers are not parameters.
 */
export function pythonParamNames(code: string, functionName: string): string[] | null {
  const source = stripPythonCommentsAndStrings(code);
  const def = new RegExp(`^def[ \\t]+${escapeRegExp(functionName)}[ \\t]*\\(`, 'm').exec(source);
  if (!def) return null;

  const names: string[] = [];
  let depth = 0;
  // Parameter lists of lambdas opened in a default value and not yet closed
  // by their `:`; a comma inside one does not end the parameter.
  let openLambdas = 0;
  let current = '';
  for (let i = def.index + def[0].length; i < source.length; i += 1) {
    const ch = source[i];
    if (depth === 0 && openLambdas === 0 && (ch === ')' || ch === ',')) {
      const name = (current.split(/[:=]/)[0] ?? '').trim().replace(/^\*+/, '');
      if (name !== '' && name !== '/') names.push(name);
      current = '';
      if (ch === ')') return names;
      continue;
    }
    if (ch === '(' || ch === '[' || ch === '{') depth += 1;
    else if (ch === ')' || ch === ']' || ch === '}') depth -= 1;
    else if (depth === 0 && ch === ':' && openLambdas > 0) openLambdas -= 1;
    else if (depth === 0 && /(^|[^A-Za-z0-9_])lambda$/.test(current + ch) && !/[A-Za-z0-9_]/.test(source[i + 1] ?? '')) openLambdas += 1;
    current += ch;
  }
  // The parameter list never closes.
  return null;
}

// Same text for the same value, whatever the order its object keys were written in.
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(record[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

const isBlank = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';

type Report = (field: string, message: string) => void;

function checkConstraints(p: ProblemSeed, issue: Report): void {
  if (p.constraints === undefined) return;
  if (parseProblemConstraints(p.constraints) === null) {
    // parseProblemConstraints also refuses an unknown kind; name it when that is the reason.
    const forbidden: unknown = (p.constraints as { forbidden?: unknown } | null)?.forbidden;
    const rules: { kind?: unknown }[] = Array.isArray(forbidden) ? forbidden.filter((r) => typeof r === 'object' && r !== null) : [];
    const index = rules.length === (forbidden as unknown[] | undefined)?.length
      ? rules.findIndex((r) => !(FORBIDDEN_CONSTRUCT_KINDS as readonly unknown[]).includes(r.kind))
      : -1;
    if (index >= 0) {
      const kind = String(rules[index]?.kind);
      issue(`constraints.forbidden[${index}]`, `has unknown kind "${kind}" (expected one of ${FORBIDDEN_CONSTRUCT_KINDS.join(', ')})`);
    } else {
      issue('constraints', 'is not in the accepted format ({ forbidden?: { kind, names, message }[], immutableParams?: string[] })');
    }
    return;
  }
  for (const [i, rule] of (p.constraints.forbidden ?? []).entries()) {
    const field = `constraints.forbidden[${i}]`;
    if (rule.names.length === 0 || rule.names.some((n) => n.trim() === '')) issue(field, 'needs at least one name');
    if (rule.message.trim() === '') issue(field, 'needs a message');
    if (rule.kind === 'operator') {
      const unknown = rule.names.find((n) => !(PYTHON_OPERATOR_NAMES as readonly string[]).includes(n));
      if (unknown !== undefined) {
        issue(field, `names unknown operator "${unknown}" (expected one of ${PYTHON_OPERATOR_NAMES.join(', ')})`);
      }
    }
  }
  for (const name of p.constraints.immutableParams ?? []) {
    if (!p.params.some((param) => param.name === name)) {
      issue('constraints.immutableParams', `"${name}" is not a declared param`);
    }
  }
}

const NOT_AN_IDENTIFIER = 'is not a Python identifier made of ASCII letters, digits and "_" (keywords excluded)';

function checkSignature(p: ProblemSeed, issue: Report): void {
  if (p.harness !== 'FUNCTION') {
    issue('harness', `"${String(p.harness)}" is not supported yet; the only harness is FUNCTION`);
  }
  if (isBlank(p.returnType)) issue('returnType', 'is empty');
  if (!Number.isInteger(p.wave) || p.wave < 1) issue('wave', `must be an integer of at least 1, but is ${JSON.stringify(p.wave)}`);
  const firstAt = new Map<string, number>();
  for (const [i, param] of p.params.entries()) {
    if (!isPythonIdentifier(param.name)) {
      issue(`params[${i}].name`, `"${param.name}" ${NOT_AN_IDENTIFIER}`);
      continue;
    }
    const earlier = firstAt.get(param.name);
    if (earlier !== undefined) issue(`params[${i}].name`, `"${param.name}" is already the name of params[${earlier}]`);
    else firstAt.set(param.name, i);
  }
}

function checkCode(p: ProblemSeed, issue: Report): void {
  if (!isPythonIdentifier(p.functionName)) {
    issue('functionName', `"${p.functionName}" ${NOT_AN_IDENTIFIER}`);
    return;
  }
  const declared = p.params.map((param) => param.name);
  // The starter code and the official solution are held to the same signature.
  for (const field of ['starterCode', 'solutionCode'] as const) {
    const found = pythonParamNames(p[field], p.functionName);
    if (found === null) {
      issue(field, `does not define the declared function (no top-level "def ${p.functionName}(...)")`);
    } else if (found.join(',') !== declared.join(',')) {
      issue(field, `parameters (${found.join(', ')}) do not match params (${declared.join(', ')}) in name and order`);
    }
  }
}

/**
 * A type annotation in lower case and without spaces, with what makes it
 * optional taken off: `Optional[X]`, `X | None` and `None | X` all give `x`.
 */
export function requiredType(annotation: string): string {
  let type = annotation.replace(/\s+/g, '').toLowerCase();
  for (;;) {
    const inner =
      /^(?:typing\.)?optional\[(.*)\]$/.exec(type)?.[1] ?? /^(.*)\|none$/.exec(type)?.[1] ?? /^none\|(.*)$/.exec(type)?.[1];
    if (inner === undefined) return type;
    type = inner;
  }
}

function checkComparison(p: ProblemSeed, issue: Report): void {
  if (!(COMPARISON_MODES as readonly string[]).includes(p.comparison)) {
    issue('comparison', `"${p.comparison}" is not a comparison mode (expected one of ${COMPARISON_MODES.join(', ')})`);
    return;
  }
  const returnType = requiredType(String(p.returnType));
  if (p.comparison === 'ANY_ORDER_OUTER' && !/^list(\[|$)/.test(returnType)) {
    issue('comparison', `ANY_ORDER_OUTER needs a list as return type, but returnType is "${p.returnType}"`);
  }
  if (p.comparison === 'ANY_ORDER_NESTED' && !/^list\[(list|tuple|set)\[/.test(returnType)) {
    issue('comparison', `ANY_ORDER_NESTED needs a list of lists, tuples or sets as return type, but returnType is "${p.returnType}"`);
  }
}

function checkCases(p: ProblemSeed, issue: Report): void {
  if (p.examples.length < MIN_EXAMPLES) issue('examples', `has ${p.examples.length} case(s), needs at least ${MIN_EXAMPLES}`);
  if (p.battery.length < MIN_BATTERY_CASES) issue('battery', `has ${p.battery.length} case(s), needs at least ${MIN_BATTERY_CASES}`);

  const cases = [
    ...p.examples.map((c, i) => ({ c, label: `examples[${i}]` })),
    ...p.battery.map((c, i) => ({ c, label: `battery[${i}]` })),
  ];
  const firstWithInput = new Map<string, string>();
  // Cases whose values can be serialized: the only ones compared and measured.
  const sound: ProblemCaseSeed[] = [];
  for (const { c, label } of cases) {
    if (!Array.isArray(c.args)) {
      issue(`${label}.args`, 'is not a list of arguments');
      continue;
    }
    if (c.args.length !== p.params.length) {
      issue(`${label}.args`, `has ${c.args.length} argument(s), params declares ${p.params.length}`);
    }
    if (c.expected === undefined) issue(`${label}.expected`, 'is missing');
    const values: [string, unknown][] = c.expected === undefined ? [['args', c.args]] : [['args', c.args], ['expected', c.expected]];
    let serializable = true;
    for (const [name, value] of values) {
      const at = (path: string) => `${label}.${name}${path === '(root)' ? '' : path}`;
      const found = findCaseValueIssue(value);
      if (found) {
        issue(at(found.path), found.message);
        serializable = false;
        continue;
      }
      const unsafe = findUnsafeInteger(value);
      if (unsafe) {
        issue(at(unsafe), `is an integer outside the safe range (±${Number.MAX_SAFE_INTEGER}) and cannot be stored exactly`);
      }
    }
    if (!serializable) continue;
    sound.push(c);
    const input = canonicalJson(c.args);
    const earlier = firstWithInput.get(input);
    if (earlier) issue(label, `repeats the input of ${earlier}`);
    else firstWithInput.set(input, label);
  }

  // A missing `expected` (reported above) is left out by JSON.stringify.
  const serialized = JSON.stringify(sound.map((c) => ({ args: c.args, expected: c.expected })));
  const bytes = Buffer.byteLength(serialized, 'utf8');
  if (bytes > PROBLEM_CASES_MAX_BYTES) {
    issue('battery', `examples and battery serialize to ${bytes} bytes, above the limit of ${PROBLEM_CASES_MAX_BYTES}`);
  }
}

/** Every structural issue of one problem file. Runs no Python and reads no database. */
export function problemSeedIssues(p: ProblemSeed): ProblemIssue[] {
  const issues: ProblemIssue[] = [];
  const issue: Report = (field, message) => issues.push({ slug: p.slug, field, message, severity: 'error' });

  if (typeof p.slug !== 'string' || !isProblemSlug(p.slug)) {
    issue('slug', 'is not in the route format (lowercase letters and digits joined by single hyphens, at most 100 characters)');
  }
  if (isBlank(p.title)) issue('title', 'is empty');
  if (isBlank(p.statement)) issue('statement', 'is empty');
  checkSignature(p, issue);
  checkCode(p, issue);
  checkComparison(p, issue);
  checkConstraints(p, issue);
  if (!Array.isArray(p.hints)) {
    issue('hints', 'is not a list');
  } else {
    if (p.hints.length > MAX_HINTS) issue('hints', `has ${p.hints.length} hints, at most ${MAX_HINTS} are allowed`);
    for (const [i, hint] of p.hints.entries()) if (isBlank(hint)) issue(`hints[${i}]`, 'is empty');
  }
  if (isBlank(p.solutionExplanation)) issue('solutionExplanation', 'is empty');
  checkCases(p, issue);
  return issues;
}

/** An item of the library seed, as far as a problem's link is concerned. */
export type LibraryItemRef = { title: string; url: string | null; format: string };

/**
 * Checks each problem's `libraryItem` against the items the library seed
 * declares. The problems seed links on title, url and the PROBLEM format, so
 * the same three are compared here. A problem without `libraryItem` is a
 * warning.
 */
export function libraryLinkIssues(problems: readonly ProblemSeed[], libraryItems: readonly LibraryItemRef[]): ProblemIssue[] {
  const issues: ProblemIssue[] = [];
  const linkedBy = new Map<string, string>();
  for (const p of problems) {
    if (!p.libraryItem) {
      issues.push({ slug: p.slug, field: 'libraryItem', message: 'is not declared, so the problem is not linked to a library item', severity: 'warning' });
      continue;
    }
    const { title, url } = p.libraryItem;
    const error = (message: string) => issues.push({ slug: p.slug, field: 'libraryItem', message, severity: 'error' });
    const matches = libraryItems.filter((item) => item.title === title && item.url === url);
    const [first] = matches;
    if (!first) {
      error(`"${title}" (${url}) is not an item of the library seed`);
    } else if (!matches.some((item) => item.format === 'PROBLEM')) {
      error(`"${title}" (${url}) has format ${first.format} in the library seed, expected PROBLEM`);
    }
    const key = canonicalJson([title, url]);
    const other = linkedBy.get(key);
    if (other) error(`"${title}" (${url}) is already linked by problem "${other}"`);
    else linkedBy.set(key, p.slug);
  }
  return issues;
}

/**
 * Every issue of the authored problems as a set: each file's own, repeated
 * slugs and, when the library seed's items are given, the library links and
 * (with the catalog) the catalog rules.
 * The problems seed and `validate:problems` both decide with this function.
 */
export function problemSetIssues(
  problems: readonly ProblemSeed[],
  libraryItems?: readonly LibraryItemRef[],
  catalog?: readonly ProblemCatalogEntry[],
): ProblemIssue[] {
  const issues = problems.flatMap(problemSeedIssues);
  const seen = new Set<string>();
  for (const [i, p] of problems.entries()) {
    if (seen.has(p.slug)) {
      issues.push({ slug: p.slug, field: 'slug', message: `is used by more than one problem (repeated at position ${i + 1})`, severity: 'error' });
    }
    seen.add(p.slug);
  }
  if (libraryItems) issues.push(...libraryLinkIssues(problems, libraryItems));
  if (libraryItems && catalog) issues.push(...catalogIssues(problems, catalog, libraryItems));
  return issues;
}

/** Throws a descriptive error, one line per issue, when a problem file cannot be seeded. */
export function validateProblemSeed(p: ProblemSeed): void {
  const errors = problemSeedIssues(p).filter((i) => i.severity === 'error');
  if (errors.length > 0) throw new Error(errors.map(formatProblemIssue).join('\n'));
}
