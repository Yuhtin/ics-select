/**
 * Problems seed — coding problems and their test cases.
 *
 * Idempotent: problems upsert by slug, test cases upsert by (problem, order);
 * cases beyond the authored list are removed.
 *
 * Run from repo root:
 *   pnpm --filter @ics-select/api seed:problems
 */
import { Prisma, PrismaClient } from '@ics-select/prisma';
import { PROBLEMS } from './problems';
import type { ProblemSeed } from './problems/types';

const prisma = new PrismaClient();

function validate(p: ProblemSeed) {
  const fail = (msg: string) => {
    throw new Error(`[${p.slug}] ${msg}`);
  };
  if (p.examples.length === 0) fail('needs at least one example case');
  if (!p.starterCode.includes(`def ${p.functionName}(`)) fail('starter code does not define the declared function');
  if (!p.solutionCode.includes(`def ${p.functionName}(`)) fail('solution does not define the declared function');
  [...p.examples, ...p.battery].forEach((c, i) => {
    if (c.args.length !== p.params.length) fail(`case ${i} has ${c.args.length} args, expected ${p.params.length}`);
  });
}

async function resolveLibraryItemId(p: ProblemSeed): Promise<string | undefined> {
  if (!p.libraryItemTitle) return undefined;
  const item = await prisma.libraryItem.findFirst({
    where: { title: p.libraryItemTitle, format: 'PROBLEM' },
    select: { id: true, problem: { select: { slug: true } } },
  });
  if (!item) {
    console.log(`  [${p.slug}] library item "${p.libraryItemTitle}" not found, left unlinked`);
    return undefined;
  }
  if (item.problem && item.problem.slug !== p.slug) {
    throw new Error(`[${p.slug}] library item is already linked to problem "${item.problem.slug}"`);
  }
  return item.id;
}

async function seedProblem(p: ProblemSeed) {
  validate(p);
  const libraryItemId = await resolveLibraryItemId(p);
  const data = {
    title: p.title,
    statement: p.statement,
    functionName: p.functionName,
    params: p.params as unknown as Prisma.InputJsonArray,
    returnType: p.returnType,
    starterCode: p.starterCode,
    comparison: p.comparison,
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
  for (const p of PROBLEMS) await seedProblem(p);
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
