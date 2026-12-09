import { linkedProblemsFor } from './linked-problems';

const T = (iso: string) => new Date(iso);

const makeDb = (o: { problems?: any[]; totals?: any[]; progress?: any[] } = {}) => ({
  problem: { findMany: jest.fn().mockResolvedValue(o.problems ?? []) },
  problemProgress: { findMany: jest.fn().mockResolvedValue(o.progress ?? []) },
  $queryRaw: jest.fn().mockResolvedValue(o.totals ?? []),
});

const TWO_SUM = { id: 'p1', slug: 'two-sum', libraryItemId: 'lib-1' };
const ANAGRAMS = { id: 'p2', slug: 'group-anagrams', libraryItemId: 'lib-2' };

const run = (db: ReturnType<typeof makeDb>, ids: string[] = ['lib-1', 'lib-2', 'lib-3']) =>
  linkedProblemsFor(db as any, 'user-1', ids);

describe('linkedProblemsFor', () => {
  it('asks for nothing when no library item is given', async () => {
    const db = makeDb();
    await expect(run(db, [])).resolves.toEqual(new Map());
    expect(db.problem.findMany).not.toHaveBeenCalled();
  });

  it('stops after one query when no item has a problem', async () => {
    const db = makeDb();
    await expect(run(db)).resolves.toEqual(new Map());
    expect(db.problem.findMany).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(db.problemProgress.findMany).not.toHaveBeenCalled();
  });

  it('issues the same three queries however many items are given', async () => {
    const problems = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, slug: `problem-${i}`, libraryItemId: `lib-${i}` }));
    const db = makeDb({ problems });
    const result = await run(db, [...problems.map((p) => p.libraryItemId), 'lib-0', 'lib-1']);
    expect(result.size).toBe(40);
    expect(db.problem.findMany).toHaveBeenCalledTimes(1);
    expect(db.$queryRaw).toHaveBeenCalledTimes(1);
    expect(db.problemProgress.findMany).toHaveBeenCalledTimes(1);
    // Repeated items are asked for once.
    expect(db.problem.findMany.mock.calls[0][0].where.libraryItemId.in).toHaveLength(40);
  });

  it('reads the submissions and the progress of the given member only', async () => {
    const db = makeDb({ problems: [TWO_SUM, ANAGRAMS] });
    await run(db);
    expect(db.problemProgress.findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1', problemId: { in: ['p1', 'p2'] } });
    const [sql, ...values] = db.$queryRaw.mock.calls[0];
    expect(sql.join('?')).toContain('"userId" = ?');
    expect(values[0]).toBe('user-1');
    expect(values[1].values).toEqual(['p1', 'p2']);
  });

  it('keys the result by library item and leaves out items with no problem', async () => {
    const db = makeDb({ problems: [TWO_SUM] });
    const result = await run(db);
    expect([...result.keys()]).toEqual(['lib-1']);
  });

  it('reports a problem with no submission as not started', async () => {
    const db = makeDb({ problems: [TWO_SUM], progress: [{ problemId: 'p1', solutionViewedAt: null, firstSolvedAt: null }] });
    expect((await run(db)).get('lib-1')).toEqual({
      slug: 'two-sum', status: 'NOT_STARTED', submissions: 0, acceptedAtSubmission: null, solvedAfterViewingSolution: false,
    });
  });

  it('reports submissions with none accepted as attempted', async () => {
    const db = makeDb({
      problems: [TWO_SUM],
      totals: [{ problemId: 'p1', submissions: 3, acceptedAtSubmission: null, firstAcceptedAt: null }],
      // The solution was opened, but the problem is not solved.
      progress: [{ problemId: 'p1', solutionViewedAt: T('2026-05-01T10:00:00Z'), firstSolvedAt: null }],
    });
    expect((await run(db)).get('lib-1')).toEqual({
      slug: 'two-sum', status: 'ATTEMPTED', submissions: 3, acceptedAtSubmission: null, solvedAfterViewingSolution: false,
    });
  });

  it('reports the position of the first accepted submission, not the total', async () => {
    const db = makeDb({
      problems: [TWO_SUM],
      totals: [{ problemId: 'p1', submissions: 5, acceptedAtSubmission: 2, firstAcceptedAt: T('2026-05-01T10:00:00Z') }],
      progress: [{ problemId: 'p1', solutionViewedAt: null, firstSolvedAt: T('2026-05-01T10:00:00Z') }],
    });
    expect((await run(db)).get('lib-1')).toEqual({
      slug: 'two-sum', status: 'SOLVED', submissions: 5, acceptedAtSubmission: 2, solvedAfterViewingSolution: false,
    });
  });

  it('marks a solve as after viewing only when the view is strictly earlier', async () => {
    const solved = { problemId: 'p1', submissions: 1, acceptedAtSubmission: 1, firstAcceptedAt: T('2026-05-01T10:00:00Z') };
    const at = async (solutionViewedAt: Date | null) => {
      const db = makeDb({
        problems: [TWO_SUM],
        totals: [solved],
        progress: [{ problemId: 'p1', solutionViewedAt, firstSolvedAt: T('2026-05-01T10:00:00Z') }],
      });
      return (await run(db)).get('lib-1')?.solvedAfterViewingSolution;
    };
    await expect(at(T('2026-05-01T09:59:59Z'))).resolves.toBe(true);
    await expect(at(T('2026-05-01T10:00:00Z'))).resolves.toBe(false);
    await expect(at(T('2026-05-01T10:00:01Z'))).resolves.toBe(false);
    await expect(at(null)).resolves.toBe(false);
  });

  it('uses the time of the first accepted submission when the progress row holds no first-solved time', async () => {
    const totals = [{ problemId: 'p1', submissions: 2, acceptedAtSubmission: 2, firstAcceptedAt: T('2026-05-01T10:00:00Z') }];
    const viewed = makeDb({
      problems: [TWO_SUM], totals,
      progress: [{ problemId: 'p1', solutionViewedAt: T('2026-05-01T09:00:00Z'), firstSolvedAt: null }],
    });
    expect((await run(viewed)).get('lib-1')).toMatchObject({ status: 'SOLVED', solvedAfterViewingSolution: true });
    const noRow = makeDb({ problems: [TWO_SUM], totals });
    expect((await run(noRow)).get('lib-1')).toMatchObject({ status: 'SOLVED', solvedAfterViewingSolution: false });
  });

  it('keeps each problem apart', async () => {
    const db = makeDb({
      problems: [TWO_SUM, ANAGRAMS],
      totals: [{ problemId: 'p2', submissions: 1, acceptedAtSubmission: 1, firstAcceptedAt: T('2026-05-01T10:00:00Z') }],
    });
    const result = await run(db);
    expect(result.get('lib-1')).toMatchObject({ slug: 'two-sum', status: 'NOT_STARTED', submissions: 0 });
    expect(result.get('lib-2')).toMatchObject({ slug: 'group-anagrams', status: 'SOLVED', acceptedAtSubmission: 1 });
  });
});
