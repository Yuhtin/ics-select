import {
  FORBIDDEN_CONSTRUCT_KINDS,
  PYTHON_OPERATOR_NAMES,
  type ComparisonMode,
  type JsonValue,
  type ProblemConstraints,
  type ProblemParam,
} from '@ics-select/shared';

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

function validateConstraints(p: ProblemSeed, fail: (msg: string) => never): void {
  for (const [i, rule] of (p.constraints?.forbidden ?? []).entries()) {
    if (!FORBIDDEN_CONSTRUCT_KINDS.includes(rule.kind)) fail(`forbidden rule ${i} has unknown kind "${rule.kind}"`);
    if (rule.names.length === 0 || rule.names.some((n) => n.trim() === '')) fail(`forbidden rule ${i} needs at least one name`);
    if (rule.message.trim() === '') fail(`forbidden rule ${i} needs a message`);
    if (rule.kind === 'operator') {
      const unknown = rule.names.find((n) => !(PYTHON_OPERATOR_NAMES as readonly string[]).includes(n));
      if (unknown !== undefined) {
        fail(`forbidden rule ${i} names unknown operator "${unknown}" (expected one of ${PYTHON_OPERATOR_NAMES.join(', ')})`);
      }
    }
  }
  for (const name of p.constraints?.immutableParams ?? []) {
    if (!p.params.some((param) => param.name === name)) fail(`immutable param "${name}" is not a declared param`);
  }
}

/** Throws a descriptive error when a problem file cannot be seeded. */
export function validateProblemSeed(p: ProblemSeed): void {
  const fail = (msg: string): never => {
    throw new Error(`[${p.slug}] ${msg}`);
  };
  if (p.examples.length === 0) fail('needs at least one example case');
  if (!p.starterCode.includes(`def ${p.functionName}(`)) fail('starter code does not define the declared function');
  if (!p.solutionCode.includes(`def ${p.functionName}(`)) fail('solution does not define the declared function');
  validateConstraints(p, fail);

  const cases = [
    ...p.examples.map((c, i) => ({ c, label: `example ${i}` })),
    ...p.battery.map((c, i) => ({ c, label: `battery case ${i}` })),
  ];
  for (const { c, label } of cases) {
    if (c.args.length !== p.params.length) {
      fail(`${label} has ${c.args.length} args, expected ${p.params.length}`);
    }
    for (const [field, value] of [['args', c.args], ['expected', c.expected]] as const) {
      const at = findUnsafeInteger(value);
      if (at) {
        fail(
          `${label}: ${field}${at === '(root)' ? '' : at} is an integer outside the safe range ` +
            `(±${Number.MAX_SAFE_INTEGER}) and cannot be stored exactly`,
        );
      }
    }
  }
}
