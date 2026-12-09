import {
  buildMemberProblems,
  median,
  type ActiveStat,
  type MemberProblemsInput,
  type StudyRow,
  type SubmissionStat,
} from './member-problems.aggregate';

const at = (iso: string) => new Date(iso);

const stat = (userId: string, problemId: string, over: Partial<SubmissionStat> = {}): SubmissionStat => ({
  userId,
  problemId,
  submissions: 1,
  failed: 0,
  acceptedAtSubmission: null,
  firstAcceptedAt: null,
  solutionViewedAt: null,
  firstSolvedAt: null,
  activeSecondsAtFirstSolve: null,
  code: { submissionId: `${userId}-${problemId}-s`, ordinal: 1, verdict: 'WRONG_ANSWER', createdAt: at('2026-11-05T12:00:00Z') },
  ...over,
});

/** A problem accepted at the n-th submission, with the active seconds measured up to it. */
const solved = (userId: string, problemId: string, n: number, seconds: number | null, over: Partial<SubmissionStat> = {}) =>
  stat(userId, problemId, {
    submissions: n,
    failed: n - 1,
    acceptedAtSubmission: n,
    firstAcceptedAt: at('2026-11-05T12:00:00Z'),
    firstSolvedAt: at('2026-11-05T12:00:00Z'),
    activeSecondsAtFirstSolve: seconds,
    code: { submissionId: `${userId}-${problemId}-ok`, ordinal: n, verdict: 'ACCEPTED', createdAt: at('2026-11-05T12:00:00Z') },
    ...over,
  });

const active = (userId: string, problemId: string, activeSeconds: number, over: Partial<ActiveStat> = {}): ActiveStat => ({
  userId,
  problemId,
  activeSeconds,
  inRange: true,
  openedBefore: false,
  ...over,
});

let nextItem = 0;
const study = (userId: string, libraryItemId: string, topicIds: string[], over: Partial<StudyRow> = {}): StudyRow => ({
  userId,
  planItemId: `pi-${(nextItem += 1)}`,
  libraryItemId,
  title: libraryItemId,
  outcome: 'DONE_EASY',
  completedAt: at('2026-11-04T12:00:00Z'),
  minutes: 60,
  reported: true,
  topicIds,
  ...over,
});

const TOPICS = [
  { id: 'hash', label: 'Hash Map' },
  { id: 'array', label: 'Array' },
  { id: 'heap', label: 'Heap' },
  { id: 'tree', label: 'Tree' },
];
const PROBLEMS = [
  { id: 'p1', slug: 'two-sum', title: 'Two Sum', topicIds: ['array', 'hash'] },
  { id: 'p2', slug: 'group-anagrams', title: 'Group Anagrams', topicIds: ['hash'] },
  { id: 'p3', slug: 'top-k', title: 'Top K', topicIds: ['heap', 'hash'] },
  { id: 'p4', slug: 'no-topic', title: 'No Topic', topicIds: [] },
];

const input = (over: Partial<MemberProblemsInput>): MemberProblemsInput => ({
  memberId: 'a',
  cohortIds: [],
  windowStart: null,
  readings: true,
  submissions: [],
  active: [],
  study: [],
  problems: PROBLEMS,
  topics: TOPICS,
  ...over,
});

describe('median', () => {
  it('is null for no value, the value for one, the mean for two, the middle for more', () => {
    expect(median([])).toBeNull();
    expect(median([7])).toBe(7);
    expect(median([4, 1])).toBe(2.5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([8, 2, 6, 4])).toBe(5);
  });
});

describe('buildMemberProblems', () => {
  // Two members, three topics, checked by hand.
  //
  // Member a: Two Sum at the first submission (300 s), Group Anagrams at the
  // third (900 s), Top K at the second after opening the solution (not
  // measured), No Topic failed twice. Study: 45 + 30 on Hash Map, 50 on an item
  // that covers Hash Map and Array, a stuck item on Heap, 35 on Tree.
  // Member b: Two Sum failed three times with the solution opened; 60 min on Hash Map.
  const submissions = [
    solved('a', 'p1', 1, 300),
    solved('a', 'p2', 3, 900),
    solved('a', 'p3', 2, null, { solutionViewedAt: at('2026-11-05T11:00:00Z') }),
    stat('a', 'p4', { submissions: 2, failed: 2 }),
    stat('b', 'p1', { submissions: 3, failed: 3, solutionViewedAt: at('2026-11-06T11:00:00Z') }),
  ];
  const activeRows = [active('a', 'p1', 360), active('a', 'p2', 1200), active('a', 'p3', 1500), active('a', 'p4', 600), active('b', 'p1', 1800)];
  const studyRows = [
    study('a', 'l1', ['hash'], { minutes: 45 }),
    study('a', 'l2', ['hash'], { minutes: 30, outcome: 'DOUBTS' }),
    study('a', 'l3', ['hash', 'array'], { minutes: 50, outcome: 'SKIPPED' }),
    study('a', 'l4', ['heap'], { minutes: 60, outcome: 'STUCK' }),
    study('a', 'l5', ['tree'], { minutes: 35, outcome: 'DONE_HARD' }),
    study('a', 'l6', ['hash'], { minutes: 40, outcome: 'PENDING', completedAt: null }),
    study('b', 'l1', ['hash'], { minutes: 60 }),
  ];
  const built = buildMemberProblems(input({ cohortIds: ['b'], submissions, active: activeRows, study: studyRows }));

  it('builds the strip of the member', () => {
    expect(built.hasActivity).toBe(true);
    expect(built.strip).toEqual({
      solved: { value: 3, attempted: 4, cohortMedian: 0 },
      // 1 of the 3 solved at the first submission; the other member solved none.
      firstTry: { pct: 33, count: 1, cohortMedianPct: null },
      // 0 + 2 + 1 + 2.
      failedSubmissions: { value: 5, cohortMedian: 3 },
      // Median of 300 and 900; Top K has no measurement.
      medianTimeToSolve: { seconds: 600, unmeasured: 1, cohortMedianSeconds: null },
      sawSolutionFirst: { value: 1, cohortMedian: 1 },
      // 45 + 30 + 50 + 35 of study; 3660 s on problems is 61 min. The other member: 60 + 30.
      hoursInvested: { selfStudyMinutes: 160, problemSeconds: 3660, totalMinutes: 221, cohortMedianMinutes: 90 },
    });
  });

  it('counts an item and a problem in every topic they cover', () => {
    const byId = Object.fromEntries(built.topics.map((t) => [t.topicId, t]));
    expect(built.topics.map((t) => t.topicId)).toEqual(['hash', 'array', 'heap']);

    expect(byId.hash).toMatchObject({
      selfStudyMinutes: 125, plannedMinutes: 165, problemSeconds: 3060,
      attempted: 3, solved: 3, firstTryPct: 33, medianSolveSeconds: 600, unmeasured: 1, sawSolutionFirst: 1,
      reading: 'STUDY_CONFIRMED',
    });
    expect(byId.hash!.items.map((i) => [i.title, i.minutes, i.outcome])).toEqual([
      ['l1', 45, 'DONE_EASY'], ['l2', 30, 'DOUBTS'], ['l3', 50, 'SKIPPED'], ['l6', 40, 'PENDING'],
    ]);
    expect(byId.hash!.problems.map((p) => [p.slug, p.submissions, p.activeSeconds, p.activeSecondsAtFirstSolve, p.result])).toEqual([
      ['group-anagrams', 3, 1200, 900, 'SOLVED'],
      ['top-k', 2, 1500, null, 'AFTER_SOLUTION'],
      ['two-sum', 1, 360, 300, 'FIRST_TRY'],
    ]);

    expect(byId.array).toMatchObject({
      selfStudyMinutes: 50, problemSeconds: 360, attempted: 1, solved: 1, firstTryPct: 100, medianSolveSeconds: 300,
      // One attempted problem is not enough to read.
      reading: null,
    });
    // The stuck item is listed and adds no self-study.
    expect(byId.heap).toMatchObject({ selfStudyMinutes: 0, plannedMinutes: 60, attempted: 1, solved: 1, sawSolutionFirst: 1, reading: null });
  });

  it('counts, without listing it, a studied topic with no problem to practise on', () => {
    expect(built.studiedTopicsWithoutProblems).toBe(1);
    expect(built.topics.some((t) => t.topicId === 'tree')).toBe(false);
  });

  it('counts, without listing it, a problem worked on that belongs to no topic', () => {
    // No Topic: in the strip (4 attempted, 600 s of the 3660), in no row.
    expect(built.problemsWithoutTopic).toBe(1);
    expect(built.topics.flatMap((t) => t.problems.map((p) => p.slug))).not.toContain('no-topic');
    const none = buildMemberProblems(input({ submissions: [solved('a', 'p1', 1, 300)] }));
    expect(none.problemsWithoutTopic).toBe(0);
    // Active time alone counts too; a problem unknown to the catalog as well.
    const timeOnly = buildMemberProblems(input({ active: [active('a', 'p4', 60), active('a', 'gone', 60)] }));
    expect(timeOnly.problemsWithoutTopic).toBe(2);
  });

  it('gives each problem the submission its code is read from', () => {
    const twoSum = built.topics[0]!.problems.find((p) => p.slug === 'two-sum')!;
    expect(twoSum.code).toEqual({ submissionId: 'a-p1-ok', ordinal: 1, verdict: 'ACCEPTED', createdAt: '2026-11-05T12:00:00.000Z' });
  });

  it('lists a studied topic whose problems were not attempted as not practised', () => {
    const other = buildMemberProblems(input({ memberId: 'b', submissions: [], active: [active('b', 'p2', 30)], study: [study('b', 'l4', ['heap'])] }));
    expect(other.topics.map((t) => [t.topicId, t.reading])).toEqual([['hash', null], ['heap', 'DID_NOT_PRACTICE']]);
    expect(other.topics[0]!.problems).toEqual([
      {
        slug: 'group-anagrams', title: 'Group Anagrams', submissions: 0, activeSeconds: 30, includesEarlierTime: false,
        activeSecondsAtFirstSolve: null, result: 'NO_SUBMISSION', code: null,
      },
    ]);
  });

  describe('cohort medians', () => {
    const others = (n: number) => Array.from({ length: n }, (_, i) => `m${i + 1}`);
    // Member m-i solved i problems at the first submission, each in i minutes, and failed i times on another.
    const cohortRows = (ids: string[]) =>
      ids.flatMap((id, i) => [
        ...Array.from({ length: i + 1 }, (_, k) => solved(id, `q${k}`, 1, (i + 1) * 60)),
        stat(id, 'unsolved', { submissions: i + 1, failed: i + 1 }),
      ]);
    const build = (n: number) => {
      const ids = others(n);
      return buildMemberProblems(input({ cohortIds: ids, submissions: [solved('a', 'p1', 1, 300), ...cohortRows(ids)] })).strip;
    };

    it('shows no comparison for a member alone in the cycle', () => {
      const strip = build(0);
      expect(strip.solved).toEqual({ value: 1, attempted: 1, cohortMedian: null });
      expect(strip.firstTry.cohortMedianPct).toBeNull();
      expect(strip.failedSubmissions.cohortMedian).toBeNull();
      expect(strip.medianTimeToSolve.cohortMedianSeconds).toBeNull();
      expect(strip.sawSolutionFirst.cohortMedian).toBeNull();
      expect(strip.hoursInvested.cohortMedianMinutes).toBeNull();
    });

    it('is the value of the other member in a cohort of two', () => {
      const strip = build(1);
      expect(strip.solved.cohortMedian).toBe(1);
      expect(strip.failedSubmissions.cohortMedian).toBe(1);
      expect(strip.medianTimeToSolve.cohortMedianSeconds).toBe(60);
    });

    it('is the mean of the two others in a cohort of three', () => {
      const strip = build(2);
      expect(strip.solved.cohortMedian).toBe(1.5);
      expect(strip.failedSubmissions.cohortMedian).toBe(1.5);
      expect(strip.medianTimeToSolve.cohortMedianSeconds).toBe(90);
    });

    it('is the middle value over more members, and never counts the member', () => {
      const strip = build(5);
      expect(strip.solved.cohortMedian).toBe(3);
      expect(strip.failedSubmissions.cohortMedian).toBe(3);
      expect(strip.medianTimeToSolve.cohortMedianSeconds).toBe(180);
      expect(strip.firstTry.cohortMedianPct).toBe(100);
    });

    it('counts members with nothing as zero, and leaves them out of the measures they do not have', () => {
      const strip = buildMemberProblems(
        input({ cohortIds: ['m1', 'idle1', 'idle2'], submissions: [solved('a', 'p1', 1, 300), solved('m1', 'p1', 2, 500)] }),
      ).strip;
      expect(strip.solved.cohortMedian).toBe(0);
      expect(strip.firstTry.cohortMedianPct).toBe(0);
      expect(strip.medianTimeToSolve.cohortMedianSeconds).toBe(500);
    });
  });

  describe('self-study', () => {
    it('counts once a material completed in two weeks, by its earliest completion', () => {
      const rows = [
        study('a', 'l1', ['hash'], { minutes: 30, completedAt: at('2026-11-04T12:00:00Z') }),
        study('a', 'l1', ['hash'], { minutes: 25, completedAt: at('2026-11-12T12:00:00Z') }),
      ];
      const out = buildMemberProblems(input({ submissions: [solved('a', 'p2', 1, 60)], study: rows }));
      expect(out.strip.hoursInvested.selfStudyMinutes).toBe(30);
      expect(out.topics[0]!.items).toHaveLength(1);
    });

    it('with a window, counts what was completed from its start on and lists what is still open', () => {
      const rows = [
        study('a', 'l1', ['hash'], { minutes: 45, completedAt: at('2026-11-04T12:00:00Z') }),
        study('a', 'l2', ['hash'], { minutes: 30, completedAt: at('2026-12-07T12:00:00Z') }),
        study('a', 'l3', ['hash'], { minutes: 40, outcome: 'PENDING', completedAt: null }),
      ];
      const out = buildMemberProblems(
        input({ windowStart: at('2026-12-02T18:00:00Z'), submissions: [solved('a', 'p2', 1, 60)], study: rows }),
      );
      expect(out.strip.hoursInvested.selfStudyMinutes).toBe(30);
      expect(out.topics[0]).toMatchObject({ selfStudyMinutes: 30, plannedMinutes: 70 });
      expect(out.topics[0]!.items.map((i) => i.title)).toEqual(['l2', 'l3']);
    });
  });

  describe('reading', () => {
    const twoAtOnce = [solved('a', 'p1', 1, 300), solved('a', 'p2', 1, 300)];
    const hash = (rows: StudyRow[], over: Partial<MemberProblemsInput> = {}) =>
      buildMemberProblems(input({ submissions: twoAtOnce, study: rows, ...over })).topics.find((t) => t.topicId === 'hash')!;

    it('reads a member who skipped the material and solves at once as already knowing the topic', () => {
      // 3 h skipped with no reported minutes: completed self-study, and no time spent.
      const skipped = hash([study('a', 'l1', ['hash'], { minutes: 180, outcome: 'SKIPPED', reported: false })]);
      expect(skipped).toMatchObject({ selfStudyMinutes: 180, reading: 'ALREADY_KNEW_IT' });
      // The same minutes studied confirm the study.
      expect(hash([study('a', 'l1', ['hash'], { minutes: 180 })]).reading).toBe('STUDY_CONFIRMED');
      // A skipped item with reported minutes is time spent.
      expect(hash([study('a', 'l1', ['hash'], { minutes: 180, outcome: 'SKIPPED', reported: true })]).reading).toBe('STUDY_CONFIRMED');
    });

    it('does not read "did not practice" from skipped material alone', () => {
      const out = buildMemberProblems(input({ study: [study('a', 'l1', ['heap'], { outcome: 'SKIPPED', reported: false })] }));
      expect(out.topics.map((t) => [t.topicId, t.selfStudyMinutes, t.reading])).toEqual([['heap', 60, null]]);
    });

    it('gives no reading to any topic in the 7-day range', () => {
      const rows = [study('a', 'l1', ['hash'], { minutes: 180 }), study('a', 'l4', ['heap'])];
      const out = buildMemberProblems(input({ readings: false, submissions: twoAtOnce, study: rows }));
      expect(out.topics.map((t) => t.reading)).toEqual([null, null, null]);
    });
  });

  describe('active time', () => {
    it('counts a problem whose latest activity is outside the range as no time, and does not list it', () => {
      // Solved earlier in the cycle, nothing this week.
      const out = buildMemberProblems(
        input({
          submissions: [solved('a', 'p1', 1, 300, { submissions: 0, failed: 0, code: null })],
          active: [active('a', 'p1', 360, { inRange: false })],
          study: [study('a', 'l1', ['hash'])],
        }),
      );
      expect(out.hasActivity).toBe(true);
      expect(out.strip.hoursInvested).toMatchObject({ problemSeconds: 0, totalMinutes: 60 });
      expect(out.topics.map((t) => [t.topicId, t.problemSeconds, t.problems])).toEqual([['hash', 0, []]]);
      expect(out.problemsWithoutTopic).toBe(0);
    });

    it('applies the same rule to the cohort', () => {
      const out = buildMemberProblems(
        input({
          cohortIds: ['b', 'c'],
          active: [active('a', 'p1', 600), active('b', 'p1', 1200, { inRange: false }), active('c', 'p1', 1800)],
        }),
      );
      // b: 0 min, c: 30 min.
      expect(out.strip.hoursInvested).toMatchObject({ problemSeconds: 600, cohortMedianMinutes: 15 });
    });

    it('marks the problems, and their topics, first opened before the cycle started', () => {
      const out = buildMemberProblems(
        input({ active: [active('a', 'p1', 600, { openedBefore: true }), active('a', 'p2', 300), active('a', 'p3', 60, { inRange: false, openedBefore: true })] }),
      );
      const flags = (id: string) => {
        const t = out.topics.find((x) => x.topicId === id)!;
        return [t.includesEarlierTime, ...t.problems.map((p) => [p.slug, p.includesEarlierTime])];
      };
      expect(flags('hash')).toEqual([true, ['group-anagrams', false], ['two-sum', true]]);
      expect(flags('array')).toEqual([true, ['two-sum', true]]);
      // Top K is outside the range: Heap has nothing to list.
      expect(out.topics.some((t) => t.topicId === 'heap')).toBe(false);
    });
  });

  describe('result of a problem', () => {
    const result = (s: SubmissionStat) =>
      buildMemberProblems(input({ submissions: [s] })).topics.find((t) => t.topicId === 'hash')!.problems[0]!.result;

    it('tells first try, solved, after the solution and not solved apart', () => {
      expect(result(solved('a', 'p2', 1, 60))).toBe('FIRST_TRY');
      expect(result(solved('a', 'p2', 4, 60))).toBe('SOLVED');
      expect(result(solved('a', 'p2', 1, 60, { solutionViewedAt: at('2026-11-05T11:59:59Z') }))).toBe('AFTER_SOLUTION');
      expect(result(stat('a', 'p2'))).toBe('NOT_SOLVED');
    });

    it('does not count a solution opened at or after the first accepted submission', () => {
      expect(result(solved('a', 'p2', 1, 60, { solutionViewedAt: at('2026-11-05T12:00:00Z') }))).toBe('FIRST_TRY');
    });

    it('uses the time of the first accepted submission when the progress row has no first-solved time', () => {
      const s = solved('a', 'p2', 2, 60, { firstSolvedAt: null, solutionViewedAt: at('2026-11-05T11:00:00Z') });
      expect(result(s)).toBe('AFTER_SOLUTION');
    });

    it('counts a solution opened on an unsolved problem', () => {
      const out = buildMemberProblems(input({ submissions: [stat('a', 'p2', { solutionViewedAt: at('2026-11-05T11:00:00Z') })] }));
      expect(out.strip.sawSolutionFirst.value).toBe(1);
    });
  });

  describe('range', () => {
    it('leaves out of every count a problem touched in the range with submissions only before it', () => {
      const out = buildMemberProblems(
        input({ submissions: [solved('a', 'p1', 1, 300, { submissions: 0, failed: 0, code: null })], active: [active('a', 'p1', 360)] }),
      );
      expect(out.hasActivity).toBe(true);
      expect(out.strip.solved).toMatchObject({ value: 0, attempted: 0 });
      expect(out.strip.medianTimeToSolve).toMatchObject({ seconds: null, unmeasured: 0 });
      expect(out.topics[0]!.problems[0]).toMatchObject({ slug: 'two-sum', submissions: 0, result: 'NO_SUBMISSION', code: null });
    });
  });

  it('reports no activity for a member with neither submissions nor active time', () => {
    const out = buildMemberProblems(input({ study: [study('a', 'l1', ['hash'])] }));
    expect(out.hasActivity).toBe(false);
    expect(out.strip.solved).toEqual({ value: 0, attempted: 0, cohortMedian: null });
  });
});
