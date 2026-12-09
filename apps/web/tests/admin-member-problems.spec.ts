/**
 * The "Problems" section of /admin/member/[id], with the API mocked.
 *
 * Mocked routes:
 *   GET /me                                   → ADMIN user
 *   GET /admin/member/u1                      → minimal member detail
 *   GET /admin/member/u1/cockpit*             → cockpit
 *   GET /admin/member/u1/problems*            → the section (varies per test)
 *   GET /problems/:slug/submissions/:id       → one submission with its code
 */
import { test, expect, type Page } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const FIXED_NOW = new Date('2026-12-09T15:00:00.000Z').getTime();

const ADMIN = {
  id: 'admin-1', email: 'admin@ics.test', name: 'Davi Admin', pictureUrl: null, role: 'ADMIN',
  privacyAcceptedAt: '2026-01-01T00:00:00.000Z', whatsappPhone: null, targetTrack: null, googleConnected: true,
};

const CYCLE = { id: 'cy1', name: '2026.2', weekNumber: 6, weeksTotal: 12, startsAt: '2026-11-02T00:00:00.000Z', endsAt: '2027-01-24T00:00:00.000Z' };
const MEMBER = { id: 'u1', name: 'Membro A', email: 'membro.a@sou.inteli.edu.br', pictureUrl: null, track: 'BIG_TECH', whatsappPhone: null };

const COCKPIT = {
  member: MEMBER,
  cycle: CYCLE,
  range: 'cycle',
  risk: { status: 'ON_TRACK', reasons: [] },
  engagement: { score: 78, cohortMedian: 60, breakdown: [{ label: 'Cohort rank', value: 15, weight: 20, status: 'ok' }], scoreByWeek: [60, 70, 78] },
  itemsCompleted: {
    total: 18, planned: 24, completionPct: 75, cohortMedian: 16, cohortMedianPlanned: 24,
    byOutcome: { DONE_EASY: 10, DONE_HARD: 5, DOUBTS: 2, STUCK: 1, PENDING: 6 },
    perWeek: [{ weekStart: '2026-11-02', byOutcome: { DONE_EASY: 3, DONE_HARD: 1, DOUBTS: 0, STUCK: 0, PENDING: 0 } }],
    needsAttention: { total: 0, stuck: 0, doubts: 0 },
  },
  timeInvested: { actualMinutes: 840, scheduledMinutes: 1440, cohortMedianMinutes: 900, naoSeiCount: 0, perWeekMinutes: [300, 280, 260] },
  behavior: {
    sessions: { value: 22, cohortMedian: 16, perWeek: [4, 5, 4] },
    daysActive: { value: 12, cycleDays: 37, cohortMedian: 12, perWeek: [3, 2, 2] },
    daysStudying: { value: 9, cycleDays: 37, cohortMedian: 11, perWeek: [2, 1, 1] },
    retros: { submitted: 4, expected: 4 },
    carryOver: { value: 0, cohortMedian: 1, perWeek: [0, 0, 0] },
    lastSeen: { occurredAt: '2026-12-08T16:24:00.000Z', surface: '/me/plan' },
  },
  topicEngagement: [
    { topicId: 't1', label: 'Hash Map', minutes: 250, pctOfTotal: 60, itemsDone: 6, itemsPlanned: 7, cohortMedianMinutes: 200 },
    { topicId: 't2', label: 'Array', minutes: 200, pctOfTotal: 40, itemsDone: 5, itemsPlanned: 5, cohortMedianMinutes: 180 },
  ],
  classAttendance: { present: 1, total: 1, cohortPresent: 1, sessions: [{ scheduledAt: '2026-11-06T18:00:00Z', status: 'PRESENT' }] },
  firstSession: { occurredAt: '2026-11-02T08:00:00Z', dayOfCycle: 1 },
  recentActivity: [],
};

const MEMBER_DETAIL = {
  member: MEMBER,
  cycle: CYCLE,
  memberships: [{ cycleId: 'cy1', cycleName: '2026.2', cycleStartsAt: CYCLE.startsAt, cycleEndsAt: CYCLE.endsAt, status: 'ACTIVE', isCurrent: true }],
  topicCoverage: [],
  timeline: [],
  retros: [],
  attendance: [],
  planWeeks: {
    current: { weekStart: '2026-12-07', weekEnd: '2026-12-13', inCycle: true, planId: null, status: null },
    next: { weekStart: '2026-12-14', weekEnd: '2026-12-20', inCycle: true, planId: null, status: null },
  },
};

const TWO_SUM_CODE = [
  'def two_sum(nums: list[int], target: int) -> list[int]:',
  '    seen = {}',
  '    for i, x in enumerate(nums):',
  '        if target - x in seen:',
  '            return [seen[target - x], i]',
  '        seen[x] = i',
  '    return []',
  '',
].join('\n');

// Code whose text looks like markup: it has to be shown, never interpreted.
// It also carries a direction-override character.
const MARKUP_CODE = 'def f(s):\n    return "<img src=x onerror=window.__ran=1><script>window.__ran=1</script>" != s  # \u202e\n';

const code = (submissionId: string, ordinal: number, verdict: string, createdAt: string) => ({ submissionId, ordinal, verdict, createdAt });

const HASH_MAP = {
  topicId: 't1', label: 'Hash Map', selfStudyMinutes: 250, plannedMinutes: 290, problemSeconds: 11340,
  includesEarlierTime: true,
  attempted: 4, solved: 3, firstTryPct: 67, medianSolveSeconds: 1080, unmeasured: 1, sawSolutionFirst: 1, reading: 'STUDY_CONFIRMED',
  items: [
    { planItemId: 'pi1', title: 'Vídeo: tabelas hash do zero', minutes: 45, outcome: 'DONE_EASY' },
    { planItemId: 'pi2', title: 'Artigo: colisões', minutes: 30, outcome: 'DONE_HARD' },
    { planItemId: 'pi3', title: 'Vídeo: contagem', minutes: 40, outcome: 'DOUBTS' },
    { planItemId: 'pi5', title: 'Livro: dicionários', minutes: 70, outcome: 'SKIPPED' },
    { planItemId: 'pi4', title: 'Artigo: LRU por dentro', minutes: 40, outcome: 'PENDING' },
  ],
  problems: [
    { includesEarlierTime: false, slug: 'group-anagrams', title: 'Group Anagrams', submissions: 3, activeSeconds: 1500, activeSecondsAtFirstSolve: 1320, result: 'SOLVED', code: code('sub-ga-3', 3, 'ACCEPTED', '2026-11-12T16:22:00.000Z') },
    { includesEarlierTime: true, slug: 'min-window', title: 'Minimum Window Substring', submissions: 4, activeSeconds: 3300, activeSecondsAtFirstSolve: null, result: 'NOT_SOLVED', code: code('sub-mw-4', 4, 'WRONG_ANSWER', '2026-12-01T16:00:00.000Z') },
    { includesEarlierTime: false, slug: 'top-k', title: 'Top K Frequent', submissions: 0, activeSeconds: 600, activeSecondsAtFirstSolve: null, result: 'NO_SUBMISSION', code: null },
    { includesEarlierTime: false, slug: 'two-sum', title: 'Two Sum', submissions: 2, activeSeconds: 420, activeSecondsAtFirstSolve: 360, result: 'FIRST_TRY', code: code('sub-ts-1', 1, 'ACCEPTED', '2026-11-05T16:00:00.000Z') },
    { includesEarlierTime: false, slug: 'subarray-sum', title: 'Subarray Sum = K', submissions: 5, activeSeconds: 2880, activeSecondsAtFirstSolve: null, result: 'AFTER_SOLUTION', code: code('sub-ss-5', 5, 'ACCEPTED', '2026-11-20T16:00:00.000Z') },
  ],
};

const topic = (topicId: string, label: string, over: object) => ({
  topicId, label, selfStudyMinutes: 0, plannedMinutes: 0, problemSeconds: 0, includesEarlierTime: false, attempted: 0, solved: 0, firstTryPct: null,
  medianSolveSeconds: null, unmeasured: 0, sawSolutionFirst: 0, reading: null, items: [], problems: [], ...over,
});

const SECTION = {
  range: 'cycle',
  cycleId: 'cy1',
  hasActivity: true,
  cohortSize: 9,
  strip: {
    solved: { value: 23, attempted: 29, cohortMedian: 17 },
    firstTry: { pct: 65, count: 15, cohortMedianPct: 48 },
    failedSubmissions: { value: 31, cohortMedian: 30 },
    medianTimeToSolve: { seconds: 960, unmeasured: 2, cohortMedianSeconds: 1320 },
    sawSolutionFirst: { value: 5, cohortMedian: 3 },
    hoursInvested: { selfStudyMinutes: 1000, problemSeconds: 42240, totalMinutes: 1704, cohortMedianMinutes: 1500 },
  },
  topics: [
    HASH_MAP,
    topic('t2', 'Array', { selfStudyMinutes: 200, problemSeconds: 6600, attempted: 9, solved: 9, firstTryPct: 78, medianSolveSeconds: 720, reading: 'STUDY_CONFIRMED' }),
    topic('t3', 'Searching', { selfStudyMinutes: 40, problemSeconds: 4200, attempted: 5, solved: 5, firstTryPct: 80, medianSolveSeconds: 840, reading: 'ALREADY_KNEW_IT' }),
    topic('t4', 'Dynamic Programming', { selfStudyMinutes: 300, problemSeconds: 12600, attempted: 4, solved: 1, firstTryPct: 0, medianSolveSeconds: 3120, sawSolutionFirst: 2, reading: 'HOURS_WITHOUT_RESULT' }),
    topic('t5', 'Sorting', { selfStudyMinutes: 90, problemSeconds: 7500, attempted: 3, solved: 1, firstTryPct: 0, medianSolveSeconds: 2460, sawSolutionFirst: 2, reading: 'LITTLE_STUDY_STUCK' }),
    topic('t6', 'Heap', { selfStudyMinutes: 120, reading: 'DID_NOT_PRACTICE' }),
  ],
  studiedTopicsWithoutProblems: 2,
  problemsWithoutTopic: 1,
};

/** The same section as the 7-day range answers it: no topic has a reading. */
const SECTION_7D = { ...SECTION, topics: SECTION.topics.map((t) => ({ ...t, reading: null })) };

type SectionMock = typeof SECTION | { status: number };

/** Mocks the page's API. Returns the URLs asked of the section and of the submissions. */
async function setup(page: Page, section: SectionMock | ((range: string) => SectionMock) = SECTION) {
  const asked = { section: [] as string[], submissions: [] as string[] };
  await page.clock.setFixedTime(FIXED_NOW);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => window.localStorage.setItem('ics_access_token', 'fake-admin-token'));
  await page.route(new RegExp(`^${API_BASE}/me$`), (r) => r.fulfill({ json: ADMIN }));
  await page.route(new RegExp(`^${API_BASE}/admin/member/[^/]+/mocks`), (r) => r.fulfill({ json: [] }));
  await page.route(new RegExp(`^${API_BASE}/admin/member/[^/]+/notes`), (r) => r.fulfill({ json: [] }));
  await page.route(new RegExp(`^${API_BASE}/admin/member/[^/?]+(\\?.*)?$`), (r) => r.fulfill({ json: MEMBER_DETAIL }));
  await page.route(new RegExp(`^${API_BASE}/admin/member/[^/]+/cockpit`), (r) => {
    const range = new URL(r.request().url()).searchParams.get('range') ?? 'cycle';
    return r.fulfill({ json: { ...COCKPIT, range, engagement: range === 'all' ? null : COCKPIT.engagement } });
  });
  await page.route(new RegExp(`^${API_BASE}/admin/member/[^/]+/problems`), (r) => {
    const url = new URL(r.request().url());
    asked.section.push(url.pathname + url.search);
    const range = url.searchParams.get('range') ?? 'cycle';
    const body = typeof section === 'function' ? section(range) : section;
    if ('status' in body) return r.fulfill({ status: body.status, json: { error: { code: 'INTERNAL', message: 'x' } } });
    return r.fulfill({ json: { ...body, range } });
  });
  await page.route(new RegExp(`^${API_BASE}/problems/[^/]+/submissions/[^/]+$`), (r) => {
    const path = new URL(r.request().url()).pathname;
    asked.submissions.push(path);
    const id = path.split('/').pop()!;
    return r.fulfill({
      json: {
        id, language: 'python', verdict: id === 'sub-mw-4' ? 'WRONG_ANSWER' : 'ACCEPTED', passed: 3, total: 3, elapsedMs: 9,
        createdAt: '2026-11-05T16:00:00.000Z', code: id === 'sub-mw-4' ? MARKUP_CODE : TWO_SUM_CODE, failedCase: null,
        evaluatedBy: 'BROWSER', verified: false,
      },
    });
  });
  // Any other request to the API fails the same way for every test.
  await page.route(new RegExp(`^${API_BASE}/(?!me$|admin/member/|problems/)`), (r) => r.fulfill({ json: [] }));
  return asked;
}

const section = (page: Page) => page.getByTestId('problems-section');
const cell = (page: Page, label: string) =>
  page.getByTestId('problems-strip').locator('div').filter({ has: page.getByText(label, { exact: true }) }).last();
const topicRow = (page: Page, label: string) => page.getByTestId('problems-topic-row').filter({ hasText: label });

test.describe('admin member page: Problems section', () => {
  test('shows the strip with each value and its cohort comparison', async ({ page }) => {
    await setup(page);
    await page.goto('/admin/member/u1');
    await expect(section(page)).toBeVisible();

    const strip = page.getByTestId('problems-strip');
    await expect(strip).toContainText('Problems · this cycle');
    await expect(strip).toContainText('vs cohort median');
    await expect(cell(page, 'Solved')).toContainText('23 / 29');
    await expect(cell(page, 'Solved')).toContainText('↑ 6 vs cohort 17');
    await expect(cell(page, 'First try')).toContainText('65%');
    await expect(cell(page, 'First try')).toContainText('↑ 17% vs cohort 48%');
    await expect(cell(page, 'Failed submissions')).toContainText('31');
    await expect(cell(page, 'Failed submissions')).toContainText('↑ 1 vs cohort 30');
    await expect(cell(page, 'Median time to solve')).toContainText('16 min');
    await expect(cell(page, 'Median time to solve')).toContainText('↓ 6 min vs cohort 22 min');
    await expect(cell(page, 'Median time to solve')).toContainText('2 solved without a measured time');
    await expect(cell(page, 'Saw solution first')).toContainText('↑ 2 vs cohort 3');
    await expect(cell(page, 'Hours invested')).toContainText('28h24');
    await expect(cell(page, 'Hours invested')).toContainText('16h40 study + 11h44 problems');
    await expect(cell(page, 'Hours invested')).toContainText('↑ 3h24 vs cohort 25h00');
    // Faster than the cohort reads as good; more solutions opened first reads as bad.
    await expect(cell(page, 'Median time to solve').getByText('↓ 6 min vs cohort 22 min')).toHaveClass(/text-outcome-done-easy/);
    await expect(cell(page, 'Saw solution first').getByText('↑ 2 vs cohort 3')).toHaveClass(/text-outcome-stuck/);
    await expect(page.getByTestId('problems-time-note')).toHaveCount(0);
  });

  test('sits after the topic engagement card and before the interests card', async ({ page }) => {
    await setup(page);
    await page.goto('/admin/member/u1');
    await expect(section(page)).toBeVisible();
    const top = async (text: string) => (await page.getByText(text, { exact: true }).first().boundingBox())!.y;
    const sectionTop = (await section(page).boundingBox())!.y;
    expect(sectionTop).toBeGreaterThan(await top('Topic engagement'));
    expect(sectionTop).toBeGreaterThan(await top('Behavior · this cycle'));
    expect(sectionTop).toBeLessThan(await top('Raw data & member retrospective'));
  });

  test('lists one row per topic with its reading', async ({ page }) => {
    await setup(page);
    await page.goto('/admin/member/u1');
    const topics = page.getByTestId('problems-topics');
    await expect(topics).toContainText('2 of 6 topics need attention');
    await expect(page.getByTestId('problems-topic-row')).toHaveCount(6);
    await expect(topics.getByRole('columnheader', { name: 'Completed self-study' })).toHaveAttribute('title', /positive outcome/);

    const hash = topicRow(page, 'Hash Map');
    // Reading is the first column after the topic. The time on problems is marked: part of it is from before the cycle.
    await expect(hash.getByRole('cell')).toHaveText(['Study confirmed', '4h10', '3h09*', '7h19', '3 of 4', '67%', '18 min', '1']);
    await expect(hash.getByRole('cell').nth(2).locator('abbr')).toHaveAttribute('title', 'Includes time from before this cycle');
    await expect(topics.getByRole('columnheader')).toHaveText([
      'Topic', 'Reading', 'Completed self-study', 'Problems', 'Total hours', 'Solved', 'First try', 'Median time', 'Saw solution first',
    ]);
    await expect(topicRow(page, 'Dynamic Programming')).toContainText('Hours without result');
    await expect(topicRow(page, 'Dynamic Programming').getByText('Hours without result')).toHaveClass(/text-outcome-stuck/);
    await expect(topicRow(page, 'Searching').getByText('Already knew it')).toHaveClass(/text-outcome-doubts/);
    await expect(topicRow(page, 'Sorting').getByText('Little study, stuck')).toHaveClass(/text-outcome-done-hard/);
    // Nothing attempted: the measures of the problems are dashes.
    await expect(topicRow(page, 'Heap').getByRole('cell')).toHaveText(['Did not practice', '2h00', '0h00', '2h00', '0 of 0', '—', '—', '—']);

    await expect(page.getByTestId('topics-without-problems')).toHaveText('2 studied topics have no problems here yet.');
    await expect(page.getByTestId('problems-without-topic')).toHaveText('1 problem has no topic.');
    await expect(page.getByTestId('readings-note')).toHaveCount(0);
    await expect(topics).toContainText('Self-reported by the member\'s browser');
    for (const label of ['Study confirmed', 'Hours without result', 'Already knew it', 'Little study, stuck', 'Did not practice']) {
      await expect(topics.getByRole('term').filter({ hasText: label })).toHaveCount(1);
    }
  });

  test('opens a topic with its self-study next to its problems', async ({ page }) => {
    await setup(page);
    await page.goto('/admin/member/u1');
    await expect(page.getByTestId('topic-detail')).toHaveCount(0);
    const toggle = topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' });
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const detail = page.getByTestId('topic-detail');
    const study = detail.getByRole('region', { name: 'Self-study' });
    await expect(study).toContainText('4h10 of 4h50');
    await expect(study.getByRole('row')).toHaveText([
      /Vídeo: tabelas hash do zero\s*45 min\s*Nailed it/,
      /Artigo: colisões\s*30 min\s*Got it \(hard\)/,
      /Vídeo: contagem\s*40 min\s*Had doubts/,
      /Livro: dicionários\s*70 min\s*Skipped/,
      /Artigo: LRU por dentro\s*40 min\s*Not yet/,
    ]);
    await expect(study).toContainText('Plan items that are themselves a problem are on the problems side.');
    // A skipped item: its own colour, and its minutes muted.
    const skipped = study.getByRole('row').filter({ hasText: 'Livro: dicionários' });
    await expect(skipped.getByText('Skipped', { exact: true })).toHaveClass(/text-outcome-skipped/);
    await expect(skipped.getByText('70 min')).toHaveClass(/text-fg-mute/);
    await expect(study.getByRole('row').filter({ hasText: 'Vídeo: contagem' }).getByText('40 min')).not.toHaveClass(/text-fg-mute/);

    const problems = detail.getByRole('region', { name: 'Problems' });
    await expect(problems).toContainText('3 solved of 4 · 3h09');
    await expect(page.getByTestId('topic-problem-row')).toHaveText([
      /Group Anagrams\s*3\s*22 min\s*Solved\s*View code/,
      /Minimum Window Substring\s*4\s*55 min\*\s*Not solved\s*View code/,
      /Top K Frequent\s*0\s*10 min\s*No submission\s*$/,
      /Two Sum\s*2\s*6 min\s*First try\s*View code/,
      // Solved with no measured time.
      /Subarray Sum = K\s*5\s*—\s*After solution\s*View code/,
    ]);

    await expect(page.getByTestId('earlier-time-note')).toHaveText('* includes time from before this cycle');

    await toggle.click();
    await expect(page.getByTestId('topic-detail')).toHaveCount(0);
  });

  test('has no note about earlier time on a topic whose problems were all opened in the cycle', async ({ page }) => {
    await setup(page, { ...SECTION, topics: [{ ...HASH_MAP, includesEarlierTime: false, problems: HASH_MAP.problems.map((x) => ({ ...x, includesEarlierTime: false })) }] });
    await page.goto('/admin/member/u1');
    await topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' }).click();
    await expect(page.getByTestId('topic-detail')).toBeVisible();
    await expect(page.getByTestId('earlier-time-note')).toHaveCount(0);
    await expect(page.getByTestId('problems-topics').locator('abbr')).toHaveCount(0);
  });

  test('"View code" shows the submission the section names, as read-only highlighted text', async ({ page }) => {
    const asked = await setup(page);
    await page.goto('/admin/member/u1');
    await topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' }).click();
    expect(asked.submissions).toEqual([]);

    await page.getByTestId('topic-problem-row').filter({ hasText: 'Two Sum' }).getByRole('button', { name: 'View code' }).click();
    const card = page.getByTestId('submission-code');
    await expect(card).toContainText('Two Sum · submission #1');
    await expect(card).toContainText('Accepted');
    await expect(card.locator('time')).toHaveAttribute('datetime', '2026-11-05T16:00:00.000Z');
    await expect(card.locator('time')).toContainText('Nov 5, 2026');
    expect(asked.submissions).toEqual(['/problems/two-sum/submissions/sub-ts-1']);

    const content = card.locator('.cm-content');
    await expect(content).toHaveAttribute('contenteditable', 'false');
    // Line by line, the text is the stored code.
    await expect.poll(async () => (await card.locator('.cm-line').allTextContents()).join('\n')).toBe(TWO_SUM_CODE);
    // Highlighted like the editor: the keyword and the builtin have their own colours.
    const colorOf = (text: string) => content.getByText(text, { exact: true }).first().evaluate((el) => getComputedStyle(el).color);
    const plain = await content.evaluate((el) => getComputedStyle(el).color);
    expect(await colorOf('def')).not.toBe(plain);
    expect(await colorOf('enumerate')).not.toBe(plain);
    expect(await colorOf('def')).not.toBe(await colorOf('enumerate'));
    expect(await content.evaluate((el) => getComputedStyle(el).fontVariantLigatures)).toBe('none');
    // Typing changes nothing.
    await content.click();
    await page.keyboard.type('x = 1');
    await expect(card.locator('.cm-line').first()).toHaveText('def two_sum(nums: list[int], target: int) -> list[int]:');

    // Another problem: its own submission replaces the first.
    await page.getByTestId('topic-problem-row').filter({ hasText: 'Minimum Window' }).getByRole('button', { name: 'View code' }).click();
    await expect(card).toContainText('Minimum Window Substring · submission #4');
    await expect(card).toContainText('Wrong Answer');
    expect(asked.submissions).toEqual(['/problems/two-sum/submissions/sub-ts-1', '/problems/min-window/submissions/sub-mw-4']);
    // Markup in the code is text: nothing of it becomes an element or runs.
    await expect(card.locator('.cm-content')).toContainText('<img src=x onerror=window.__ran=1><script>window.__ran=1</script>');
    await expect(card.locator('.cm-content img:not(.cm-widgetBuffer), .cm-content script')).toHaveCount(0);
    // The direction-override character is drawn as a visible mark.
    await expect(card.locator('.cm-specialChar')).toHaveCount(1);
    expect(await page.evaluate(() => (window as unknown as { __ran?: number }).__ran)).toBeUndefined();

    await page.getByRole('button', { name: 'Hide code' }).click();
    await expect(page.getByTestId('submission-code')).toHaveCount(0);
  });

  test('cuts very long code at the display limit and says so', async ({ page }) => {
    await setup(page);
    await page.route(new RegExp(`^${API_BASE}/problems/two-sum/submissions/sub-ts-1$`), (r) =>
      r.fulfill({
        json: {
          id: 'sub-ts-1', language: 'python', verdict: 'ACCEPTED', passed: 3, total: 3, elapsedMs: 9, createdAt: '2026-11-05T16:00:00.000Z',
          code: `${'x = 1\n'.repeat(4000)}END_MARK = 1\n`, failedCase: null, evaluatedBy: 'BROWSER', verified: false,
        },
      }),
    );
    await page.goto('/admin/member/u1');
    await topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' }).click();
    await page.getByTestId('topic-problem-row').filter({ hasText: 'Two Sum' }).getByRole('button', { name: 'View code' }).click();
    const card = page.getByTestId('submission-code');
    await expect(card).toContainText('Showing the first 20,000 characters.');
    await expect(card.locator('.cm-line').first()).toHaveText('x = 1');
    // The viewer scrolls inside its own box.
    const box = await card.getByTestId('code-viewer').boundingBox();
    expect(box!.height).toBeLessThanOrEqual(421);
  });

  test('says so when the code cannot be loaded, and loads it on a retry', async ({ page }) => {
    const asked = await setup(page);
    let fail = true;
    await page.route(new RegExp(`^${API_BASE}/problems/two-sum/submissions/sub-ts-1$`), (r) =>
      fail ? r.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'submission not found' } } }) : r.fallback(),
    );
    await page.goto('/admin/member/u1');
    await topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' }).click();
    await page.getByTestId('topic-problem-row').filter({ hasText: 'Two Sum' }).getByRole('button', { name: 'View code' }).click();
    const card = page.getByTestId('submission-code');
    // No silent retry: the failure is on screen after the one request.
    await expect(card.getByRole('alert')).toContainText('Could not load the code.', { timeout: 3_000 });
    let requests = 0;
    page.on('request', (r) => { if (r.url().endsWith('/problems/two-sum/submissions/sub-ts-1')) requests += 1; });
    await page.waitForTimeout(2_500);
    expect(requests).toBe(0);
    expect(asked.submissions).toEqual([]);
    fail = false;
    await card.getByRole('button', { name: 'Try again' }).click();
    await expect(card.locator('.cm-line').first()).toHaveText('def two_sum(nums: list[int], target: int) -> list[int]:');
  });

  test('is absent, wrapper and labels included, for a member with no activity on problems', async ({ page }) => {
    const asked = await setup(page, { ...SECTION, hasActivity: false, topics: [] });
    await page.goto('/admin/member/u1');
    await expect(page.getByText('Topic engagement', { exact: true })).toBeVisible();
    await expect.poll(() => asked.section.length).toBeGreaterThan(0);
    await expect(section(page)).toHaveCount(0);
    await expect(page.getByText(/Problems ·/)).toHaveCount(0);
    await expect(page.getByText('Self-study × problems')).toHaveCount(0);
    await expect(page.getByText('Self-reported by the member\'s browser')).toHaveCount(0);
    // The cards around it are where they were.
    await expect(page.getByText('Behavior · this cycle')).toBeVisible();
    await expect(page.getByText('Raw data & member retrospective')).toBeVisible();
  });

  test('is absent when it cannot be loaded, and the rest of the page stays', async ({ page }) => {
    const asked = await setup(page, { status: 500 });
    await page.goto('/admin/member/u1');
    await expect(page.getByText('Topic engagement', { exact: true })).toBeVisible();
    await expect.poll(() => asked.section.length).toBeGreaterThan(0);
    await expect(section(page)).toHaveCount(0);
    await expect(page.getByText('Failed to load cockpit')).toHaveCount(0);
  });

  test('follows the range selector of the page', async ({ page }) => {
    const asked = await setup(page, (range) =>
      range === 'all'
        ? {
            ...SECTION,
            cohortSize: 0,
            strip: {
              solved: { ...SECTION.strip.solved, cohortMedian: null as unknown as number },
              firstTry: { ...SECTION.strip.firstTry, cohortMedianPct: null as unknown as number },
              failedSubmissions: { ...SECTION.strip.failedSubmissions, cohortMedian: null as unknown as number },
              medianTimeToSolve: { ...SECTION.strip.medianTimeToSolve, cohortMedianSeconds: null as unknown as number },
              sawSolutionFirst: { ...SECTION.strip.sawSolutionFirst, cohortMedian: null as unknown as number },
              hoursInvested: { ...SECTION.strip.hoursInvested, cohortMedianMinutes: null as unknown as number },
            },
          }
        : range === '7d' ? SECTION_7D : SECTION,
    );
    await page.goto('/admin/member/u1');
    await expect(page.getByTestId('problems-strip')).toContainText('Problems · this cycle');
    expect(asked.section).toEqual(['/admin/member/u1/problems?range=cycle']);
    const topics = page.getByTestId('problems-topics');
    await expect(topics.getByRole('columnheader', { name: 'Problems' })).toHaveAttribute('title', 'Active time on the problems of the topic');

    await page.getByRole('button', { name: '7d', exact: true }).click();
    await expect(page.getByTestId('problems-strip')).toContainText('Problems · last 7 days');
    await expect(page.getByTestId('problems-time-note')).toHaveText('Problems hours: time on problems touched in the last 7 days.');
    expect(asked.section.at(-1)).toBe('/admin/member/u1/problems?range=7d');
    // Seven days have no readings: a line says so in place of the legend, and no count of topics that need attention.
    await expect(page.getByTestId('readings-note')).toHaveText('Readings use the whole cycle');
    await expect(topics.getByText('How to read')).toHaveCount(0);
    await expect(topics.getByRole('term')).toHaveCount(0);
    await expect(topics).toContainText('6 topics in the last 7 days');
    await expect(topics).not.toContainText('need attention');
    await expect(topicRow(page, 'Hash Map').getByRole('cell').first()).toHaveText('—');
    await expect(topics.getByRole('columnheader', { name: 'Problems' })).toHaveAttribute('title', /touched in the last 7 days/);

    // No cohort across cycles: an em dash under each value, and no "vs cohort" caption.
    await page.getByRole('button', { name: 'All', exact: true }).click();
    const strip = page.getByTestId('problems-strip');
    await expect(strip).toContainText('Problems · all cycles');
    await expect(strip).not.toContainText('cohort');
    for (const label of ['Solved', 'First try', 'Failed submissions', 'Median time to solve', 'Saw solution first', 'Hours invested']) {
      await expect(cell(page, label).getByText('—', { exact: true })).toBeVisible();
    }
    await expect(page.getByTestId('problems-time-note')).toHaveCount(0);
    expect(asked.section.at(-1)).toBe('/admin/member/u1/problems?range=all');
  });

  test('keeps the section on screen while a change of range loads', async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    let requested = false;
    await setup(page);
    await page.route(new RegExp(`^${API_BASE}/admin/member/[^/]+/problems\\?.*range=7d`), async (r) => {
      requested = true;
      await held;
      await r.fulfill({ json: { ...SECTION_7D, range: '7d' } });
    });
    await page.goto('/admin/member/u1');
    await expect(section(page)).toBeVisible();
    const below = page.getByText('Raw data & member retrospective');
    const before = (await below.boundingBox())!.y;

    await page.getByRole('button', { name: '7d', exact: true }).click();
    // The answer has not arrived: the section is still there, with the cycle's values, and nothing below moved.
    await expect.poll(() => requested).toBe(true);
    await expect(section(page)).toBeVisible();
    await expect(page.getByTestId('problems-strip')).toContainText('Problems · this cycle');
    expect((await below.boundingBox())!.y).toBe(before);

    release();
    await expect(page.getByTestId('problems-strip')).toContainText('Problems · last 7 days');
  });

  for (const theme of ['light', 'dark'] as const) {
    for (const width of [768, 980, 1280, 1440]) {
      test(`shows topic and reading without scrolling at ${width}px in ${theme}, with a topic and its code open`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((value) => localStorage.setItem('ics-theme', value), theme);
        await setup(page);
        await page.goto('/admin/member/u1');
        await expect(section(page)).toBeVisible();

        // The reading of every topic is on screen as the page loads.
        for (const label of ['Study confirmed', 'Hours without result', 'Little study, stuck']) {
          const pill = (await page.getByTestId('problems-topic-row').getByText(label, { exact: true }).first().boundingBox())!;
          expect(pill.x).toBeGreaterThanOrEqual(0);
          expect(pill.x + pill.width).toBeLessThanOrEqual(width);
        }

        // Scrolled to its far side, the table keeps the topic column in place, over the cells that pass under it.
        const name = topicRow(page, 'Dynamic Programming').getByRole('rowheader');
        const left = (await name.boundingBox())!.x;
        const scrolled = await name.evaluate((el) => {
          let scroller = el.parentElement;
          while (scroller && getComputedStyle(scroller).overflowX !== 'auto') scroller = scroller.parentElement;
          scroller!.scrollLeft = scroller!.scrollWidth;
          return scroller!.scrollLeft;
        });
        expect((await name.boundingBox())!.x).toBe(left);
        if (width < 1148) expect(scrolled).toBeGreaterThan(0);
        const paint = await name.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { background: cs.backgroundColor, rule: cs.borderRightWidth, position: cs.position };
        });
        expect(paint.position).toBe('sticky');
        expect(paint.rule).toBe('1px');
        expect(paint.background).not.toMatch(/rgba\(.*, 0\)$|transparent/);

        await topicRow(page, 'Hash Map').getByRole('button', { name: 'Hash Map' }).click();
        await page.getByTestId('topic-problem-row').filter({ hasText: 'Two Sum' }).getByRole('button', { name: 'View code' }).click();
        await expect(page.getByTestId('submission-code').locator('.cm-line').first()).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        // The open topic fits the visible width: its first title is on screen.
        const title = await page.getByTestId('topic-detail').getByText('Vídeo: tabelas hash do zero').boundingBox();
        expect(title!.x).toBeGreaterThanOrEqual(0);
        expect(title!.x + title!.width).toBeLessThanOrEqual(width);
        // Each line number sits on its line, once the code is on screen.
        await page.getByTestId('code-viewer').evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await expect
          .poll(() =>
            page.getByTestId('code-viewer').evaluate((el) => {
              const tops = (selector: string) => Array.from(el.querySelectorAll(selector)).map((n) => n.getBoundingClientRect().top);
              const numbers = tops('.cm-lineNumbers .cm-gutterElement').slice(1);
              const lines = tops('.cm-line');
              return numbers.length === lines.length ? Math.max(...lines.map((top, i) => Math.abs(top - numbers[i]))) : -1;
            }),
          )
          .toBeLessThanOrEqual(2);
      });
    }
  }
});
