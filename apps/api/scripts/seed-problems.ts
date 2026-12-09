/**
 * Problems seed — coding problems and their test cases.
 *
 * Idempotent: problems upsert by slug, test cases upsert by (problem, order);
 * cases beyond the authored list are removed. Every problem is validated
 * before anything is written, with the rules `validate:problems` applies.
 *
 * Run from repo root:
 *   pnpm --filter @ics-select/api seed:problems
 */
import { Prisma, PrismaClient } from '@ics-select/prisma';
import { PROBLEMS } from './problems';
import { ITEMS } from './seed-library';
import { PROBLEM_CATALOG } from '../src/problems/problem-catalog-data';
import { formatProblemIssue, problemSetIssues, type ProblemSeed } from '../src/problems/problem-seed';
import { renderUnlinkedSummary } from '../src/problems/problem-validation-report';

const prisma = new PrismaClient();

// Problems whose declared library item is not in this database.
const unlinked: string[] = [];

async function resolveLibraryItemId(p: ProblemSeed): Promise<string | undefined> {
  if (!p.libraryItem) return undefined;
  const { title, url } = p.libraryItem;
  const item = await prisma.libraryItem.findFirst({
    where: { title, url, format: 'PROBLEM' },
    select: { id: true, problem: { select: { slug: true } } },
  });
  if (!item) {
    console.log(`  [${p.slug}] library item "${title}" (${url}) not found, left unlinked`);
    unlinked.push(p.slug);
    return undefined;
  }
  if (item.problem && item.problem.slug !== p.slug) {
    throw new Error(`[${p.slug}] library item is already linked to problem "${item.problem.slug}"`);
  }
  return item.id;
}

async function seedProblem(p: ProblemSeed) {
  const libraryItemId = await resolveLibraryItemId(p);
  const data = {
    title: p.title,
    statement: p.statement,
    functionName: p.functionName,
    params: p.params as unknown as Prisma.InputJsonArray,
    returnType: p.returnType,
    starterCode: p.starterCode,
    comparison: p.comparison,
    // A problem file without constraints clears whatever was stored.
    constraints: p.constraints ? (p.constraints as unknown as Prisma.InputJsonObject) : Prisma.DbNull,
    harness: p.harness,
    wave: p.wave,
    hints: p.hints,
    solutionCode: p.solutionCode,
    solutionExplanation: p.solutionExplanation,
    // undefined keeps whatever link is already stored.
    libraryItemId,
  };
  const cases = [
    ...p.examples.map((c) => ({ ...c, isExample: true })),
    ...p.battery.map((c) => ({ ...c, isExample: false })),
  ];

  await prisma.$transaction(async (tx) => {
    const problem = await tx.problem.upsert({
      where: { slug: p.slug },
      update: data,
      create: { slug: p.slug, ...data },
    });
    for (const [order, c] of cases.entries()) {
      const fields = {
        args: c.args as Prisma.InputJsonArray,
        // A top-level JSON null (function returns None) needs Prisma's sentinel.
        expected: c.expected === null ? Prisma.JsonNull : (c.expected as Prisma.InputJsonValue),
        isExample: c.isExample,
      };
      await tx.problemTestCase.upsert({
        where: { problemId_order: { problemId: problem.id, order } },
        update: fields,
        create: { problemId: problem.id, order, ...fields },
      });
    }
    await tx.problemTestCase.deleteMany({ where: { problemId: problem.id, order: { gte: cases.length } } });
  });
  console.log(
    `  [${p.slug}] ${p.examples.length} examples + ${p.battery.length} battery cases${libraryItemId ? ', linked to library item' : ''}`,
  );
}

async function main() {
  console.log(`Upserting ${PROBLEMS.length} problem(s)...`);
  // The same rules as `validate:problems`.
  const issues = problemSetIssues(PROBLEMS, ITEMS, PROBLEM_CATALOG);
  for (const i of issues.filter((x) => x.severity === 'warning')) console.log(`  warning: ${formatProblemIssue(i)}`);
  const errors = issues.filter((x) => x.severity === 'error');
  if (errors.length > 0) throw new Error(`invalid problem content:\n${errors.map(formatProblemIssue).join('\n')}`);
  for (const p of PROBLEMS) await seedProblem(p);
  // Not a failure: the library seed may not have run on this database yet.
  for (const line of renderUnlinkedSummary(unlinked)) console.log(line);
  console.log('Seed complete.');
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
