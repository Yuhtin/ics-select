import { PrismaService } from '../../common/prisma/prisma.service';
import { isLocalDatabaseUrl } from '../../problems/test-database';
import { MemberProblemsService } from './member-problems.service';

/**
 * Runs the statements of the section against a real PostgreSQL database with
 * the migrations applied. The database is named by PROBLEMS_TEST_DATABASE_URL
 * and has to be on this machine; without the variable the suite is skipped.
 * Every row it writes has an id that starts with the id of the run, and it
 * removes them when it ends.
 */
const url = process.env.PROBLEMS_TEST_DATABASE_URL ?? '';
const local = isLocalDatabaseUrl(url);
if (url !== '' && !local) throw new Error('PROBLEMS_TEST_DATABASE_URL must name a database on localhost');
const suite = local ? describe : describe.skip;

// Unique to this run: the time it started and a random part.
const RUN = `mp-test-${Date.now().toString(36)}-${Math.floor(Math.random() * 0x1000000).toString(36)}`;
const id = (name: string) => `${RUN}-${name}`;
const at = (text: string) => new Date(`${text}Z`);

/** Statements one request runs, the ones Prisma issues for nested reads included. */
const STATEMENTS_PER_REQUEST = 15;

/** The instant the section is read at: a Wednesday, 18:00 UTC. */
const NOW = at('2026-12-09T18:00:00');

suite('member problems section against PostgreSQL', () => {
  jest.setTimeout(60_000);

  let db: PrismaService | undefined;
  // A client whose session reports times in another time zone.
  let zoned: PrismaService | undefined;
  let svc: MemberProblemsService;
  let statements = 0;

  const connect = (extra = '') =>
    new PrismaService({
      datasources: { db: { url: `${url}${url.includes('?') ? '&' : '?'}connection_limit=4${extra}` } },
      log: [{ emit: 'event', level: 'query' }],
    } as any);

  const newMember = async (name: string, cycles: string[]) => {
    await db!.user.create({
      data: {
        id: id(name), email: `${id(name)}@example.com`, name: `Member ${name}`,
        memberships: { create: cycles.map((cycle) => ({ cycleId: id(cycle) })) },
      },
    });
  };

  type PlanRow = [item: string, outcome: string, completedAt: string | null, scheduled: number | null, actual: number | null];
  const newPlan = (member: string, cycle: string, weekStart: string, rows: PlanRow[]) => {
    const start = at(`${weekStart}T00:00:00`);
    return db!.weeklyPlan.create({
      data: {
        id: id(`plan-${member}-${weekStart}`), userId: id(member), cycleId: id(cycle), weekStart: start,
        weekEnd: new Date(start.getTime() + 6 * 86_400_000), status: 'PUBLISHED',
        items: {
          create: rows.map(([item, outcome, completedAt, scheduledMinutes, actualMinutes], order) => ({
            id: id(`pi-${member}-${weekStart}-${order}`), libraryItemId: id(item), order, outcome: outcome as any,
            completedAt: completedAt ? at(completedAt) : null, scheduledMinutes, actualMinutes,
          })),
        },
      },
    });
  };

  let submissionCount = 0;
  const submit = (member: string, problem: string, verdict: string, createdAt: string) => {
    submissionCount += 1;
    return db!.problemSubmission.create({
      data: {
        id: id(`s-${member}-${problem}-${String(submissionCount).padStart(3, '0')}`), userId: id(member),
        problemId: id(problem), language: 'python', code: `# ${member} ${problem} ${verdict}\n`, verdict: verdict as any,
        passedCases: verdict === 'ACCEPTED' ? 1 : 0, totalCases: 1, elapsedMs: 5, createdAt: at(createdAt),
      },
      select: { id: true },
    });
  };

  const progress = (
    member: string, problem: string,
    data: { activeSeconds: number; atSolve?: number | null; solved?: string; viewed?: string; last: string; opened?: string },
  ) =>
    db!.problemProgress.create({
      data: {
        id: id(`g-${member}-${problem}`), userId: id(member), problemId: id(problem),
        activeSeconds: data.activeSeconds, activeSecondsAtFirstSolve: data.atSolve ?? null,
        firstSolvedAt: data.solved ? at(data.solved) : null, solutionViewedAt: data.viewed ? at(data.viewed) : null,
        lastActiveAt: at(data.last), firstOpenedAt: at(data.opened ?? data.last),
      },
    });

  // The submissions "View code" has to open, by name.
  const shown: Record<string, string> = {};

  beforeAll(async () => {
    db = connect();
    zoned = connect('&options=-c%20TimeZone%3DAmerica/Sao_Paulo');
    (db as any).$on('query', () => {
      statements += 1;
    });
    svc = new MemberProblemsService(db);

    await db.user.create({ data: { id: id('author'), email: `${id('author')}@example.com`, name: 'Author', role: 'ADMIN' } });
    // The main cycle starts on a Wednesday: its window opens on the Monday of that week, 2 November.
    await db.cycle.createMany({
      data: [
        { id: id('past'), name: id('past'), startsAt: at('2026-08-03T00:00:00'), endsAt: at('2026-10-25T00:00:00'), status: 'ARCHIVED' },
        { id: id('main'), name: id('main'), startsAt: at('2026-11-04T00:00:00'), endsAt: at('2027-01-31T00:00:00') },
        { id: id('solo'), name: id('solo'), startsAt: at('2026-11-02T00:00:00'), endsAt: at('2027-01-31T00:00:00') },
      ],
    });
    await db.topic.createMany({
      data: ['t1', 't2', 't3', 't4'].map((t, i) => ({ id: id(t), slug: id(t), label: `Topic ${i + 1}`, order: 900_000 + i })),
    });

    const item = (name: string, topics: string[], estimatedMinutes: number, format: 'VIDEO' | 'PROBLEM' = 'VIDEO') =>
      db!.libraryItem.create({
        data: {
          id: id(name), title: `Item ${name}`, format, difficulty: 'EASY', estimatedMinutes, tags: [], createdById: id('author'),
          topics: { create: topics.map((t, i) => ({ topicId: id(t), isPrimary: i === 0 })) },
        },
      });
    await item('s1', ['t1'], 45);
    await item('s2', ['t1', 't2'], 40);
    await item('s3', ['t3'], 60);
    await item('s4', ['t4'], 35);
    await item('lp1', ['t2', 't1'], 30, 'PROBLEM');
    await item('lp2', ['t1'], 30, 'PROBLEM');
    await item('lp3', ['t3', 't1'], 30, 'PROBLEM');
    await item('lp5', ['t3'], 30, 'PROBLEM');

    const problem = (name: string, title: string, libraryItem: string | null) =>
      db!.problem.create({
        data: {
          id: id(name), slug: id(name), title, libraryItemId: libraryItem ? id(libraryItem) : null, statement: 's',
          functionName: 'f', params: [], returnType: 'int', starterCode: 'def f():\n    pass', solutionCode: 'def f():\n    return 1',
          solutionExplanation: 'e',
        },
      });
    await problem('p1', 'Alpha', 'lp1');
    await problem('p2', 'Beta', 'lp2');
    await problem('p3', 'Gamma', 'lp3');
    // Delta has no library item, so no topic.
    await problem('p4', 'Delta', null);
    await problem('p5', 'Epsilon', 'lp5');

    await newMember('a', ['past', 'main']);
    await newMember('b', ['main']);
    await newMember('c', ['main']);
    await newMember('d', ['solo']);

    // Member a. Self-study: s1 50 (done again a week later, counted once),
    // s2 30 (scheduled, no reported time), s4 35 (the estimate). The item of
    // problem p1 and the stuck s3 add nothing.
    // In the earlier cycle: s3 done, and s4 done a week after that cycle ended.
    await newPlan('a', 'past', '2026-08-03', [
      ['s3', 'DONE_EASY', '2026-08-05T14:00:00', 60, 55],
      ['s4', 'DONE_EASY', '2026-11-01T14:00:00', 35, null],
    ]);
    await newPlan('a', 'main', '2026-11-02', [
      ['s1', 'DONE_EASY', '2026-11-03T14:00:00', 45, 50],
      ['s2', 'DOUBTS', '2026-11-04T14:00:00', 30, null],
      ['lp1', 'DONE_EASY', '2026-11-04T15:00:00', 30, 20],
      ['s3', 'STUCK', '2026-11-05T14:00:00', 60, 60],
    ]);
    await newPlan('a', 'main', '2026-11-09', [
      ['s1', 'DONE_HARD', '2026-11-10T14:00:00', 45, 99],
      ['s4', 'SKIPPED', '2026-12-08T14:00:00', null, null],
    ]);
    // p1: accepted at the first instant of the window, then a failure in the last week.
    shown.a_p1_accepted = (await submit('a', 'p1', 'ACCEPTED', '2026-11-02T00:00:00')).id;
    shown.a_p1_last = (await submit('a', 'p1', 'WRONG_ANSWER', '2026-12-08T12:00:00')).id;
    // p2: a failure before the cycle, accepted in it at the second submission.
    await submit('a', 'p2', 'WRONG_ANSWER', '2026-10-20T12:00:00');
    shown.a_p2_accepted = (await submit('a', 'p2', 'ACCEPTED', '2026-11-12T12:00:00')).id;
    // p3: two failures, the solution, then accepted; an earlier accepted one is not the last.
    await submit('a', 'p3', 'WRONG_ANSWER', '2026-11-18T10:00:00');
    await submit('a', 'p3', 'RUNTIME_ERROR', '2026-11-18T10:10:00');
    await submit('a', 'p3', 'ACCEPTED', '2026-11-18T10:40:00');
    shown.a_p3_accepted = (await submit('a', 'p3', 'ACCEPTED', '2026-11-19T10:00:00')).id;
    await submit('a', 'p3', 'TIME_LIMIT_EXCEEDED', '2026-11-20T10:00:00');
    // p4, with no topic: one failure in the last week.
    shown.a_p4_last = (await submit('a', 'p4', 'WRONG_ANSWER', '2026-12-05T12:00:00')).id;
    await progress('a', 'p1', { activeSeconds: 400, atSolve: 300, solved: '2026-11-02T00:00:00', last: '2026-12-08T12:00:00' });
    await progress('a', 'p2', { activeSeconds: 1000, atSolve: 900, solved: '2026-11-12T12:00:00', last: '2026-11-12T12:05:00' });
    await progress('a', 'p3', { activeSeconds: 2000, solved: '2026-11-18T10:40:00', viewed: '2026-11-18T10:20:00', last: '2026-11-20T10:00:00' });
    await progress('a', 'p4', { activeSeconds: 500, last: '2026-12-05T12:00:00' });
    // p5, in the earlier cycle only: opened before it started, accepted in it at the first submission.
    shown.a_p5_accepted = (await submit('a', 'p5', 'ACCEPTED', '2026-09-10T12:00:00')).id;
    await progress('a', 'p5', {
      activeSeconds: 250, atSolve: 200, solved: '2026-09-10T12:00:00', last: '2026-09-10T12:00:00', opened: '2026-07-20T12:00:00',
    });

    // Member b: 60 min of study; p1 failed twice with the solution opened; time on p2 from before the cycle.
    await newPlan('b', 'main', '2026-11-02', [['s1', 'DONE_EASY', '2026-11-05T14:00:00', 45, 60]]);
    await submit('b', 'p1', 'WRONG_ANSWER', '2026-11-06T12:00:00');
    await submit('b', 'p1', 'WRONG_ANSWER', '2026-11-06T12:10:00');
    await progress('b', 'p1', { activeSeconds: 1200, viewed: '2026-11-06T12:05:00', last: '2026-11-06T12:10:00' });
    await progress('b', 'p2', { activeSeconds: 700, last: '2026-10-01T12:00:00' });

    // Member c has nothing. Member d is alone in another cycle.
    await submit('d', 'p1', 'ACCEPTED', '2026-11-10T12:00:00');
    await progress('d', 'p1', { activeSeconds: 100, atSolve: 90, solved: '2026-11-10T12:00:00', last: '2026-11-10T12:00:00' });
  });

  // Runs whether or not the setup finished: removes the rows of this run and closes every connection.
  afterAll(async () => {
    try {
      if (!db) return;
      const mine = { startsWith: `${RUN}-` };
      await db.problemSubmission.deleteMany({ where: { id: mine } });
      await db.problemProgress.deleteMany({ where: { id: mine } });
      await db.weeklyPlan.deleteMany({ where: { id: mine } });
      await db.problem.deleteMany({ where: { id: mine } });
      await db.libraryItem.deleteMany({ where: { id: mine } });
      await db.topic.deleteMany({ where: { id: mine } });
      await db.user.deleteMany({ where: { id: mine } });
      await db.cycle.deleteMany({ where: { id: mine } });
    } finally {
      await Promise.allSettled([db, zoned].map((client) => client?.$disconnect()));
    }
  });

  const read = (member: string, cycle: string, range: 'cycle' | '7d' | 'all', client = svc) =>
    client.get(id(member), id(cycle), range, NOW);

  it('reads the cycle of a member with the numbers checked by hand', async () => {
    const out = await read('a', 'main', 'cycle');
    expect(out).toMatchObject({
      range: 'cycle', cycleId: id('main'), hasActivity: true, cohortSize: 2, studiedTopicsWithoutProblems: 1,
      // Delta has no library item: it is in the strip and in no row.
      problemsWithoutTopic: 1,
    });
    expect(out.topics.flatMap((t) => t.problems.map((x) => x.title))).not.toContain('Delta');
    expect(out.strip).toEqual({
      // p1, p2 and p3 of the four attempted; the others solved none.
      solved: { value: 3, attempted: 4, cohortMedian: 0 },
      // Only p1 at the first submission. No other member solved anything.
      firstTry: { pct: 33, count: 1, cohortMedianPct: null },
      // p1 1, p2 0 in the cycle, p3 3, p4 1; the others 2 and 0.
      failedSubmissions: { value: 5, cohortMedian: 1 },
      // 300 and 900; p3 was not measured.
      medianTimeToSolve: { seconds: 600, unmeasured: 1, cohortMedianSeconds: null },
      // p3; the others 1 and 0.
      sawSolutionFirst: { value: 1, cohortMedian: 0.5 },
      // 50 + 30 + 35 of study and 3900 s on problems; the others 60 + 20 and 0.
      hoursInvested: { selfStudyMinutes: 115, problemSeconds: 3900, totalMinutes: 180, cohortMedianMinutes: 40 },
    });

    expect(out.topics.map((t) => t.label)).toEqual(['Topic 1', 'Topic 2', 'Topic 3']);
    const [t1, t2, t3] = out.topics;
    expect(t1).toMatchObject({
      selfStudyMinutes: 80, plannedMinutes: 80, problemSeconds: 3400, attempted: 3, solved: 3, firstTryPct: 33,
      // 80 min of study and a third at the first submission: nothing to read.
      medianSolveSeconds: 600, unmeasured: 1, sawSolutionFirst: 1, reading: null, includesEarlierTime: false,
    });
    expect(t1!.items.map((i) => [i.title, i.minutes, i.outcome])).toEqual([['Item s1', 50, 'DONE_EASY'], ['Item s2', 30, 'DOUBTS']]);
    expect(t1!.problems.map((p) => [p.title, p.submissions, p.activeSeconds, p.activeSecondsAtFirstSolve, p.result])).toEqual([
      ['Alpha', 2, 400, 300, 'FIRST_TRY'],
      ['Beta', 1, 1000, 900, 'SOLVED'],
      ['Gamma', 5, 2000, null, 'AFTER_SOLUTION'],
    ]);
    expect(t2).toMatchObject({
      selfStudyMinutes: 30, problemSeconds: 400, attempted: 1, solved: 1, firstTryPct: 100, medianSolveSeconds: 300,
      // One attempted problem is not enough to read.
      sawSolutionFirst: 0, reading: null,
    });
    expect(t2!.items.map((i) => i.title)).toEqual(['Item s2']);
    // The stuck item is listed and counts no self-study.
    expect(t3).toMatchObject({ selfStudyMinutes: 0, plannedMinutes: 60, attempted: 1, solved: 1, unmeasured: 1, reading: null });
    expect(t3!.items.map((i) => [i.title, i.outcome])).toEqual([['Item s3', 'STUCK']]);
  });

  it('opens for "View code" the last accepted submission, or the last one, with its position among the member’s own', async () => {
    const out = await read('a', 'main', 'cycle');
    const code = Object.fromEntries(out.topics[0]!.problems.map((p) => [p.title, p.code]));
    expect(code.Alpha).toEqual({ submissionId: shown.a_p1_accepted, ordinal: 1, verdict: 'ACCEPTED', createdAt: '2026-11-02T00:00:00.000Z' });
    // The failure from before the cycle is the member's first submission on the problem.
    expect(code.Beta).toEqual({ submissionId: shown.a_p2_accepted, ordinal: 2, verdict: 'ACCEPTED', createdAt: '2026-11-12T12:00:00.000Z' });
    expect(code.Gamma).toEqual({ submissionId: shown.a_p3_accepted, ordinal: 4, verdict: 'ACCEPTED', createdAt: '2026-11-19T10:00:00.000Z' });
    // The code that is stored under that id is the one of that submission.
    const stored = await db!.problemSubmission.findUniqueOrThrow({ where: { id: shown.a_p3_accepted }, select: { code: true } });
    expect(stored.code).toBe('# a p3 ACCEPTED\n');
  });

  it('reads the last seven days: submissions, study and active time of the problems touched in the window', async () => {
    const out = await read('a', 'main', '7d');
    expect(out.strip).toMatchObject({
      // p1 (solved before, submitted again) and p4.
      solved: { value: 1, attempted: 2, cohortMedian: 0 },
      firstTry: { pct: 100, count: 1 },
      failedSubmissions: { value: 2, cohortMedian: 0 },
      medianTimeToSolve: { seconds: 300, unmeasured: 0 },
      sawSolutionFirst: { value: 0, cohortMedian: 0 },
      // s4 was completed in the window; p1 (400 s) and p4 (500 s) were last active in it.
      // Nobody else touched a problem or completed study this week.
      hoursInvested: { selfStudyMinutes: 35, problemSeconds: 900, totalMinutes: 50, cohortMedianMinutes: 0 },
    });
    expect(out.problemsWithoutTopic).toBe(1);
    // A reading uses the whole cycle.
    expect(out.topics.map((t) => [t.label, t.reading])).toEqual([['Topic 1', null], ['Topic 2', null]]);
    const t1 = out.topics[0]!;
    expect(t1).toMatchObject({ selfStudyMinutes: 0, plannedMinutes: 0, attempted: 1, solved: 1, problemSeconds: 400 });
    // Beta and Gamma were solved earlier in the cycle and not touched this week.
    expect(t1.problems.map((p) => [p.title, p.submissions, p.activeSeconds, p.result])).toEqual([['Alpha', 1, 400, 'FIRST_TRY']]);
    // Only the failure is in the window: it is the one shown, as the member's second on the problem.
    expect(t1.problems[0]!.code).toMatchObject({ submissionId: shown.a_p1_last, ordinal: 2, verdict: 'WRONG_ANSWER' });
  });

  it('shows a member with nothing this week as no time on problems, with the section kept', async () => {
    const out = await read('b', 'main', '7d');
    expect(out.hasActivity).toBe(true);
    expect(out.strip.solved).toMatchObject({ value: 0, attempted: 0 });
    expect(out.strip.hoursInvested).toMatchObject({ selfStudyMinutes: 0, problemSeconds: 0, totalMinutes: 0 });
    expect(out.topics).toEqual([]);
  });

  it('reads a past cycle up to the end of its last day, with nothing from after it', async () => {
    const out = await read('a', 'past', 'cycle');
    expect(out).toMatchObject({ cycleId: id('past'), hasActivity: true, cohortSize: 0, studiedTopicsWithoutProblems: 0, problemsWithoutTopic: 0 });
    expect(out.strip).toEqual({
      // p2 failed on 20 October, p5 accepted in September. p2 was accepted in the next cycle.
      solved: { value: 1, attempted: 2, cohortMedian: null },
      firstTry: { pct: 100, count: 1, cohortMedianPct: null },
      failedSubmissions: { value: 1, cohortMedian: null },
      medianTimeToSolve: { seconds: 200, unmeasured: 0, cohortMedianSeconds: null },
      sawSolutionFirst: { value: 0, cohortMedian: null },
      // s3; s4 was completed after the cycle ended. Only p5 was last active in the cycle.
      hoursInvested: { selfStudyMinutes: 55, problemSeconds: 250, totalMinutes: 59, cohortMedianMinutes: null },
    });
    expect(out.topics.map((t) => t.label)).toEqual(['Topic 1', 'Topic 3']);
    const [t1, t3] = out.topics;
    // Beta as it was then: one failed submission, no time counted, not solved.
    expect(t1!.problems).toEqual([
      expect.objectContaining({ title: 'Beta', submissions: 1, activeSeconds: 0, activeSecondsAtFirstSolve: null, result: 'NOT_SOLVED' }),
    ]);
    expect(t1!.problems[0]!.code).toMatchObject({ ordinal: 1, verdict: 'WRONG_ANSWER', createdAt: '2026-10-20T12:00:00.000Z' });
    expect(t3).toMatchObject({ selfStudyMinutes: 55, problemSeconds: 250, attempted: 1, solved: 1, includesEarlierTime: true });
    expect(t3!.problems).toEqual([
      expect.objectContaining({ title: 'Epsilon', submissions: 1, activeSeconds: 250, includesEarlierTime: true, result: 'FIRST_TRY' }),
    ]);
    expect(t3!.problems[0]!.code).toMatchObject({ submissionId: shown.a_p5_accepted });
    // Nothing stored after the last day of the cycle is in the answer.
    const end = at('2026-10-25T23:59:59.999').getTime();
    for (const problem of out.topics.flatMap((t) => t.problems)) {
      if (problem.code) expect(new Date(problem.code.createdAt).getTime()).toBeLessThanOrEqual(end);
    }
  });

  it('counts a submission of the last day of a cycle and not one of the day after', async () => {
    await newMember('e', ['past']);
    await submit('e', 'p1', 'WRONG_ANSWER', '2026-10-25T23:59:59');
    await submit('e', 'p1', 'ACCEPTED', '2026-10-26T00:00:00');
    await progress('e', 'p1', { activeSeconds: 80, viewed: '2026-10-26T00:00:00', last: '2026-10-25T23:59:59' });
    const out = await read('e', 'past', 'cycle');
    expect(out.strip.solved).toMatchObject({ value: 0, attempted: 1 });
    expect(out.strip.failedSubmissions.value).toBe(1);
    // The solution was opened the day after.
    expect(out.strip.sawSolutionFirst.value).toBe(0);
    expect(out.strip.hoursInvested.problemSeconds).toBe(80);
    // Member e is now in the cohort of member a for that cycle.
    expect((await read('a', 'past', 'cycle')).cohortSize).toBe(1);
  });

  it('reads every cycle of the member without a cohort', async () => {
    const out = await read('a', 'main', 'all');
    expect(out.cohortSize).toBe(0);
    expect(out.strip).toEqual({
      // p5 of the earlier cycle is the fifth attempted and the fourth solved.
      solved: { value: 4, attempted: 5, cohortMedian: null },
      firstTry: { pct: 50, count: 2, cohortMedianPct: null },
      // The failure on p2 from before the cycle is counted.
      failedSubmissions: { value: 6, cohortMedian: null },
      // 200, 300 and 900.
      medianTimeToSolve: { seconds: 300, unmeasured: 1, cohortMedianSeconds: null },
      sawSolutionFirst: { value: 1, cohortMedian: null },
      // s3 was completed in the earlier cycle: 115 + 55. 3900 + 250 s on problems.
      hoursInvested: { selfStudyMinutes: 170, problemSeconds: 4150, totalMinutes: 239, cohortMedianMinutes: null },
    });
    // 55 min of study there; of its two problems, one was solved after opening the solution.
    expect(out.topics[2]).toMatchObject({ label: 'Topic 3', selfStudyMinutes: 55, attempted: 2, solved: 2, reading: null, includesEarlierTime: false });
    expect(out.topics[0]!.problems[1]).toMatchObject({ title: 'Beta', submissions: 2 });
  });

  it('compares a member with the other two, and counts active time only when its latest activity is in the cycle', async () => {
    const out = await read('b', 'main', 'cycle');
    expect(out.cohortSize).toBe(2);
    expect(out.strip).toEqual({
      // The others: a with 3 and c with 0.
      solved: { value: 0, attempted: 1, cohortMedian: 1.5 },
      firstTry: { pct: null, count: 0, cohortMedianPct: 33 },
      failedSubmissions: { value: 2, cohortMedian: 2.5 },
      medianTimeToSolve: { seconds: null, unmeasured: 0, cohortMedianSeconds: 600 },
      sawSolutionFirst: { value: 1, cohortMedian: 0.5 },
      // 1200 s on p1; the 700 s on p2 are from before the cycle. The others: 180 and 0.
      hoursInvested: { selfStudyMinutes: 60, problemSeconds: 1200, totalMinutes: 80, cohortMedianMinutes: 90 },
    });
    // One attempted problem is not enough to read.
    expect(out.topics.map((t) => [t.label, t.reading])).toEqual([['Topic 1', null], ['Topic 2', null]]);
    expect(out.topics[0]!.problems).toEqual([
      expect.objectContaining({ title: 'Alpha', submissions: 2, result: 'NOT_SOLVED', activeSeconds: 1200 }),
    ]);
  });

  it('reports no activity for a member without submissions or active time', async () => {
    const out = await read('c', 'main', 'cycle');
    expect(out).toMatchObject({ hasActivity: false, topics: [], cohortSize: 2 });
    expect(out.strip.solved).toEqual({ value: 0, attempted: 0, cohortMedian: 1.5 });
  });

  it('shows no comparison for a member alone in their cycle', async () => {
    const out = await read('d', 'solo', 'cycle');
    expect(out).toMatchObject({ hasActivity: true, cohortSize: 0 });
    expect(out.strip).toEqual({
      solved: { value: 1, attempted: 1, cohortMedian: null },
      firstTry: { pct: 100, count: 1, cohortMedianPct: null },
      failedSubmissions: { value: 0, cohortMedian: null },
      medianTimeToSolve: { seconds: 90, unmeasured: 0, cohortMedianSeconds: null },
      sawSolutionFirst: { value: 0, cohortMedian: null },
      hoursInvested: { selfStudyMinutes: 0, problemSeconds: 100, totalMinutes: 2, cohortMedianMinutes: null },
    });
  });

  it('answers an empty section for a member who is not in the named cycle', async () => {
    const out = await read('d', 'main', 'cycle');
    expect(out).toMatchObject({ cycleId: null, hasActivity: false, topics: [] });
  });

  it('reads the same from a session in another time zone', async () => {
    const elsewhere = new MemberProblemsService(zoned!);
    for (const range of ['cycle', '7d', 'all'] as const) {
      expect(await read('a', 'main', range, elsewhere)).toEqual(await read('a', 'main', range));
    }
  });

  it('runs the same number of statements whatever the size of the cohort and of its work', async () => {
    statements = 0;
    await read('a', 'main', 'cycle');
    const before = statements;
    expect(before).toBe(STATEMENTS_PER_REQUEST);

    for (let i = 0; i < 6; i += 1) {
      const name = `x${i}`;
      await newMember(name, ['main']);
      await newPlan(name, 'main', '2026-11-02', [['s1', 'DONE_EASY', '2026-11-03T14:00:00', 45, 45], ['s2', 'PENDING', null, 40, null]]);
      await submit(name, 'p1', 'WRONG_ANSWER', '2026-11-06T12:00:00');
      await submit(name, 'p2', 'ACCEPTED', '2026-11-07T12:00:00');
      await progress(name, 'p2', { activeSeconds: 300, atSolve: 240, solved: '2026-11-07T12:00:00', last: '2026-11-07T12:00:00' });
    }

    statements = 0;
    const out = await read('a', 'main', 'cycle');
    expect(statements).toBe(before);
    expect(out.cohortSize).toBe(8);
    // Six members with 1 solved, b and c with none.
    expect(out.strip.solved.cohortMedian).toBe(1);
    expect(out.strip.medianTimeToSolve.cohortMedianSeconds).toBe(240);
  });
});
