import type { ComparisonMode, JsonValue, ProblemParam } from '@ics-select/shared';

export type ProblemCaseSeed = { args: JsonValue[]; expected: JsonValue };

/**
 * One coding problem, authored as a versioned file. The seed upserts it by
 * `slug`. Statement, hints and explanation are pt-BR; identifiers are English.
 */
export type ProblemSeed = {
  slug: string;
  title: string;
  // Title of the LibraryItem this problem corresponds to. Linked when the
  // item exists in the database; left unlinked otherwise.
  libraryItemTitle: string | null;
  // Markdown subset rendered by the problem page: paragraphs, `- ` bullets,
  // `## ` headings and inline `code`.
  statement: string;
  functionName: string;
  params: ProblemParam[];
  returnType: string;
  starterCode: string;
  comparison: ComparisonMode;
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
