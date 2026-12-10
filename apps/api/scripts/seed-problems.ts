/**
 * Problems seed — coding problems and their test cases.
 *
 * Idempotent: problems upsert by slug, test cases upsert by (problem, order);
 * cases beyond the authored list are removed. Every problem is validated
 * before anything is written, with the rules `validate:problems` applies.
 * What is already stored as authored is left untouched, so a run with no
 * content change writes nothing. A problem that fails is reported and the
 * others still go in.
 *
 * Run from repo root:
 *   pnpm --filter @ics-select/api seed:problems
 */
import { Prisma, PrismaClient } from '@ics-select/prisma';
import { PROBLEMS } from './problems';
import { ITEMS } from './seed-library';
import { formatProblemIssue, problemSetIssues, type ProblemSeed } from '../src/problems/problem-seed';
import { renderUnlinkedSummary } from '../src/problems/problem-validation-report';

const prisma = new PrismaClient();

// Problems whose declared library item is not in this database.
const unlinked: string[] = [];

// Problems that could not be written in this run.
const failed: string[] = [];

/** Text that is equal for equal JSON values, whatever the order of the keys. */
function stable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stable(record[k])}`)
    .join(',')}}`;
}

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

  // The fields as they are stored, to tell whether the row needs a write.
  const authored = {
    title: p.title,
    statement: p.statement,
    functionName: p.functionName,
    params: p.params,
    returnType: p.returnType,
    starterCode: p.starterCode,
    comparison: p.comparison,
    constraints: p.constraints ?? null,
    harness: p.harness,
    wave: p.wave,
    hints: p.hints,
    solutionCode: p.solutionCode,
    solutionExplanation: p.solutionExplanation,
  };

  let written = 0;
  await prisma.$transaction(
    async (tx) => {
      const stored = await tx.problem.findUnique({
        where: { slug: p.slug },
        include: { testCases: { select: { order: true, args: true, expected: true, isExample: true } } },
      });
      let problemId: string;
      if (!stored) {
        problemId = (await tx.problem.create({ data: { slug: p.slug, ...data }, select: { id: true } })).id;
        written += 1;
      } else {
        problemId = stored.id;
        const { testCases: _cases, id: _id, slug: _slug, libraryItemId: storedLink, createdAt: _c, updatedAt: _u, ...fields } = stored;
        const sameLink = libraryItemId === undefined || libraryItemId === storedLink;
        if (!sameLink || stable(fields) !== stable(authored)) {
          await tx.problem.update({ where: { id: problemId }, data });
          written += 1;
        }
      }
      const storedByOrder = new Map((stored?.testCases ?? []).map((c) => [c.order, c]));
      for (const [order, c] of cases.entries()) {
        const before = storedByOrder.get(order);
        if (
          before &&
          before.isExample === c.isExample &&
          stable(before.args) === stable(c.args) &&
          stable(before.expected) === stable(c.expected)
        ) {
          continue;
        }
        const fields = {
          args: c.args as Prisma.InputJsonArray,
          // A top-level JSON null (function returns None) needs Prisma's sentinel.
          expected: c.expected === null ? Prisma.JsonNull : (c.expected as Prisma.InputJsonValue),
          isExample: c.isExample,
        };
        await tx.problemTestCase.upsert({
          where: { problemId_order: { problemId, order } },
          update: fields,
          create: { problemId, order, ...fields },
        });
        written += 1;
      }
      const surplus = await tx.problemTestCase.deleteMany({ where: { problemId, order: { gte: cases.length } } });
      written += surplus.count;
    },
    // A large battery is many writes; the default five seconds is short for it.
    { timeout: 120_000, maxWait: 20_000 },
  );
  console.log(
    `  [${p.slug}] ${p.examples.length} examples + ${p.battery.length} battery cases${libraryItemId ? ', linked to library item' : ''}${written === 0 ? ', unchanged' : `, ${written} row(s) written`}`,
  );
}

async function main() {
  console.log(`Upserting ${PROBLEMS.length} problem(s)...`);
  // The same rules as `validate:problems`.
  const issues = problemSetIssues(PROBLEMS, ITEMS);
  for (const i of issues.filter((x) => x.severity === 'warning')) console.log(`  warning: ${formatProblemIssue(i)}`);
  const errors = issues.filter((x) => x.severity === 'error');
  if (errors.length > 0) throw new Error(`invalid problem content:\n${errors.map(formatProblemIssue).join('\n')}`);
  for (const p of PROBLEMS) {
    try {
      await seedProblem(p);
    } catch (err) {
      // One problem that cannot be written does not hold back the others.
      failed.push(p.slug);
      console.error(`  [${p.slug}] not written:`, err);
    }
  }
  // Not a failure: the library seed may not have run on this database yet.
  for (const line of renderUnlinkedSummary(unlinked)) console.log(line);
  const known = new Set(PROBLEMS.map((p) => p.slug));
  const extra = (await prisma.problem.findMany({ select: { slug: true } })).filter((row) => !known.has(row.slug));
  if (extra.length > 0) {
    console.log(`Stored problems that are not in the content, left as they are: ${extra.map((r) => r.slug).join(', ')}`);
  }
  if (failed.length > 0) {
    process.exitCode = 1;
    console.error(`Seed FAILED for ${failed.length} problem(s): ${failed.join(', ')}`);
    return;
  }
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
