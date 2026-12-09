import { expect, test, type Page } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

type Status = 'SOLVED' | 'ATTEMPTED' | 'NOT_STARTED';
const topic = (slug: string, label: string, topicOrder: number, isPrimary: boolean, order: number | null = null) => ({
  id: `t-${slug}`, slug, label, isPrimary, order, topicOrder,
});
const ARRAY = (order: number) => topic('array', 'Arrays', 0, true, order);
const HASHMAP = topic('hashmap', 'Hash Maps', 1, false);

// As the API returns it: ordered by title. The page puts it in learning order.
const catalogue = [
  { slug: 'group-anagrams', title: 'Group Anagrams', difficulty: 'MEDIUM', topics: [ARRAY(19), HASHMAP] },
  { slug: 'kth-largest', title: 'Kth Largest Element', difficulty: 'HARD', topics: [topic('heap', 'Heaps', 8, true, 2)] },
  { slug: 'scratch-pad', title: 'Scratch Pad', difficulty: null, topics: [] },
  { slug: 'top-k-frequent-elements', title: 'Top K Frequent Elements', difficulty: 'MEDIUM', topics: [ARRAY(20), HASHMAP, topic('heap', 'Heaps', 8, false, 1)] },
  { slug: 'two-sum', title: 'Two Sum', difficulty: 'EASY', topics: [ARRAY(8), HASHMAP] },
];
const LEARNING_ORDER = ['Two Sum', 'Group Anagrams', 'Top K Frequent Elements', 'Kth Largest Element', 'Scratch Pad'];

const STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    pass';
const twoSum = {
  slug: 'two-sum', title: 'Two Sum', language: 'python',
  statement: 'Você recebe uma lista de inteiros `nums` e um inteiro `target`.\n\nDevolva os dois índices em ordem crescente.',
  functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: STARTER, comparison: 'EXACT',
  difficulty: 'EASY', sourceUrl: null,
  examples: [{ args: [[2, 7, 11, 15], 9], expected: [0, 1] }],
};
const battery = [...twoSum.examples, { args: [[3, 2, 4], 6], expected: [1, 2] }];

const CORRECT = 'def two_sum(nums, target):\n    return solve(nums, target)  # correct';
const WRONG = 'def two_sum(nums, target):\n    return []';

type MockOptions = {
  /** The member's status per slug before anything is submitted. */
  statuses?: Record<string, Status>;
  problems?: typeof catalogue;
  /** Replaces the Python runner with one that answers from a marker in the code. */
  fakeRunner?: boolean;
  /** Submissions of two-sum the member already has, newest first. */
  submissions?: PastSubmission[];
};

type PastSubmission = {
  id: string; language: string; code: string; verdict: string; passed: number; total: number;
  failedCase: unknown; elapsedMs: number; evaluatedBy: string; verified: boolean; createdAt: string;
};
const past = (o: Partial<PastSubmission>): PastSubmission => ({
  id: 'p1', language: 'python', code: CORRECT, verdict: 'ACCEPTED', passed: 2, total: 2, failedCase: null,
  elapsedMs: 5, evaluatedBy: 'BROWSER', verified: false, createdAt: new Date().toISOString(), ...o,
});

type RunnerCounters = { __runCalls: number; __prepared: number; __disposed: number };
const counters = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as RunnerCounters;
    return { runs: w.__runCalls, prepared: w.__prepared, disposed: w.__disposed };
  });

async function mockProblems(page: Page, options: MockOptions = {}) {
  // Verdicts the member received per slug: what the list status is derived from.
  const verdicts = new Map<string, string[]>();
  const submissions = [...(options.submissions ?? [])];
  // Holds the answer to the battery request until the test lets it go.
  let releaseBattery: () => void = () => undefined;
  const batteryGate = { hold: false, release: () => releaseBattery() };
  await page.addInitScript(() => localStorage.setItem('ics_access_token', 'problems-token'));
  if (options.fakeRunner) {
    await page.addInitScript(() => {
      const answers: Record<string, unknown> = { '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2] };
      type Execution = { actual: unknown; stdout: string; error: null; timedOut: boolean; elapsedMs: number };
      const w = window as unknown as { __icsCodeRunner: unknown; __runCalls: number; __prepared: number; __disposed: number };
      w.__runCalls = 0;
      w.__prepared = 0;
      w.__disposed = 0;
      // Injected through the CodeRunner seam: nothing is executed.
      w.__icsCodeRunner = {
        prepare() {
          w.__prepared += 1;
        },
        dispose() {
          w.__disposed += 1;
        },
        async run(request: {
          code: string;
          cases: { args: unknown[] }[];
          stopWhen?: (execution: Execution, index: number) => boolean;
        }) {
          w.__runCalls += 1;
          const executions: Execution[] = [];
          for (const [index, c] of request.cases.entries()) {
            const actual = request.code.includes('# correct') ? answers[JSON.stringify(c.args)] : [];
            const execution = { actual, stdout: '', error: null, timedOut: false, elapsedMs: 1 };
            executions.push(execution);
            if (request.stopWhen?.(execution, index)) break;
          }
          return executions;
        },
      };
    });
  }
  const statusOf = (slug: string): Status => {
    const own = verdicts.get(slug) ?? [];
    if (own.includes('ACCEPTED')) return 'SOLVED';
    return own.length > 0 ? 'ATTEMPTED' : options.statuses?.[slug] ?? 'NOT_STARTED';
  };
  const requests: string[] = [];
  await page.route(`${API_BASE}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push(`${req.method()} ${path}`);
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/problems') {
      return route.fulfill({ json: (options.problems ?? catalogue).map((p) => ({ ...p, status: statusOf(p.slug) })) });
    }
    if (path === '/problems/two-sum') return route.fulfill({ json: twoSum });
    if (path === '/problems/two-sum/progress') {
      return route.fulfill({ json: { firstOpenedAt: '2026-01-01T00:00:00Z', solutionViewedAt: null, firstSolvedAt: null } });
    }
    if (path === '/problems/two-sum/cases') {
      if (batteryGate.hold) await new Promise<void>((resolve) => (releaseBattery = resolve));
      return route.fulfill({ json: { hash: 'a'.repeat(64), cases: battery } });
    }
    if (path === '/problems/two-sum/submissions') {
      if (req.method() === 'GET') {
        return route.fulfill({
          json: submissions.map(({ id, language, verdict, passed, total, elapsedMs, createdAt }) => ({
            id, language, verdict, passed, total, elapsedMs, createdAt,
          })),
        });
      }
      const { batteryHash: _sent, ...body } = req.postDataJSON();
      verdicts.set('two-sum', [...(verdicts.get('two-sum') ?? []), body.verdict]);
      const failedCase = body.failedCase && {
        ...body.failedCase, ...battery[body.failedCase.index], caseOmitted: false, caseOmittedReason: null,
      };
      const created = past({ ...body, failedCase, id: `s${verdicts.get('two-sum')!.length}` });
      submissions.unshift(created);
      return route.fulfill({ status: 201, json: created });
    }
    const found = submissions.find((s) => path === `/problems/two-sum/submissions/${s.id}`);
    if (found) return route.fulfill({ json: found });
    return route.fulfill({ json: {} });
  });
  return { requests, batteryGate };
}

const rows = (page: Page) => page.getByTestId('problem-row');
const row = (page: Page, title: string) => rows(page).filter({ hasText: title });
const titles = (page: Page) => page.getByTestId('problem-title');
const chip = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group }).getByRole('button', { name, exact: true });
const topicSelect = (page: Page) => page.getByLabel('Topic');
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });

test('the rail shows Problems after Calendar, active on the list and on a problem', async ({ page }) => {
  await mockProblems(page, { fakeRunner: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/me/problems');
  const nav = mainNav(page);
  const labels = await nav.getByRole('link').allTextContents();
  expect(labels.slice(labels.indexOf('Calendar'), labels.indexOf('Calendar') + 3)).toEqual(['Calendar', 'Problems', 'Cohort']);
  const link = nav.getByRole('link', { name: 'Problems', exact: true });
  await expect(link).toHaveAttribute('href', '/me/problems');
  await expect(link).toHaveAttribute('aria-current', 'page');
  await expect(nav.getByRole('link', { name: 'Calendar', exact: true })).not.toHaveAttribute('aria-current', 'page');

  await page.goto('/me/problems/two-sum');
  await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Problems', exact: true })).toHaveAttribute('aria-current', 'page');

  await page.goto('/me/calendar');
  await expect(mainNav(page).getByRole('link', { name: 'Problems', exact: true })).not.toHaveAttribute('aria-current', 'page');
});

for (const width of [390, 360, 320]) {
  test(`the mobile navigation shows Problems and its six labels keep apart at ${width}px`, async ({ page }) => {
    await mockProblems(page);
    await page.setViewportSize({ width, height: 780 });
    await page.goto('/me/problems');
    await expect(page.getByTestId('member-rail')).toBeHidden();
    const nav = mainNav(page);
    const link = nav.getByRole('link', { name: 'Problems', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
    // The bottom bar names Opportunities with its shorter label.
    await expect(nav.getByRole('link')).toHaveText(['Today', 'Calendar', 'Problems', 'Cohort', 'Jobs', 'Profile']);
    await expect(nav.getByRole('link', { name: 'Jobs', exact: true })).toHaveAttribute('href', '/me/opportunities');

    // Each label is measured by its text: the box of its element also holds padding.
    const labels = await nav.locator('a > span:last-child').evaluateAll((spans) =>
      spans.map((span) => {
        const range = document.createRange();
        range.selectNodeContents(span);
        const { left, right } = range.getBoundingClientRect();
        return { text: span.textContent, left, right, cut: span.scrollWidth > span.clientWidth };
      }),
    );
    expect(labels).toHaveLength(6);
    expect(labels[0]!.left).toBeGreaterThanOrEqual(0);
    expect(labels[5]!.right).toBeLessThanOrEqual(width);
    for (const [i, label] of labels.entries()) {
      // No label is cut short, and the text of each keeps a gap to the text of the next one.
      expect(label.cut, `${label.text} is cut`).toBe(false);
      if (i > 0) expect(label.left - labels[i - 1]!.right, `gap before ${label.text}`).toBeGreaterThanOrEqual(6);
    }
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('the rail keeps the full Opportunities label', async ({ page }) => {
  await mockProblems(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/me/problems');
  await expect(mainNav(page).getByRole('link', { name: 'Opportunities', exact: true })).toBeVisible();
  await expect(mainNav(page).getByRole('link', { name: 'Jobs', exact: true })).toHaveCount(0);
});

test('lists every problem in learning order with difficulty, topics and the member status', async ({ page }) => {
  await mockProblems(page, { statuses: { 'two-sum': 'SOLVED', 'group-anagrams': 'ATTEMPTED' } });
  await page.goto('/me/problems');
  await expect(page.getByRole('heading', { level: 1, name: 'Problems' })).toBeVisible();
  await expect(rows(page)).toHaveCount(5);
  await expect(titles(page)).toHaveText(LEARNING_ORDER);
  await expect(page.getByTestId('problems-summary')).toHaveText('1 of 5 solved');

  const solved = row(page, 'Two Sum');
  await expect(solved).toHaveAttribute('data-status', 'SOLVED');
  await expect(solved).toContainText('Arrays · Hash Maps');
  await expect(solved).toContainText('Easy');
  await expect(solved).toContainText('Solved');
  await expect(row(page, 'Group Anagrams')).toContainText('Attempted');
  await expect(row(page, 'Group Anagrams')).toContainText('Medium');
  await expect(row(page, 'Kth Largest Element')).toContainText('Not started');
  await expect(row(page, 'Kth Largest Element')).toContainText('Heaps');
  // A problem with no library item has no topic and no difficulty.
  await expect(row(page, 'Scratch Pad').getByRole('link')).toHaveText('Scratch PadNot started');
  await expect(solved.getByRole('link')).toHaveAttribute('href', '/me/problems/two-sum');
});

test('a row opens its problem', async ({ page }) => {
  await mockProblems(page, { fakeRunner: true });
  await page.goto('/me/problems');
  await row(page, 'Two Sum').getByRole('link').click();
  await expect(page).toHaveURL(/\/me\/problems\/two-sum$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
});

test('filters by topic, difficulty and status, kept in the address and across a reload', async ({ page }) => {
  await mockProblems(page, { statuses: { 'two-sum': 'SOLVED', 'group-anagrams': 'ATTEMPTED' } });
  await page.goto('/me/problems');
  await expect(rows(page)).toHaveCount(5);
  await expect(topicSelect(page).locator('option')).toHaveText(['All topics', 'Arrays', 'Hash Maps', 'Heaps']);

  // A topic matches every problem that covers it, ordered by its place in that topic.
  await topicSelect(page).selectOption('heap');
  await expect(page).toHaveURL(/\/me\/problems\?topic=heap$/);
  await expect(rows(page)).toHaveCount(2);
  await expect(titles(page)).toHaveText(['Top K Frequent Elements', 'Kth Largest Element']);

  await chip(page, 'Difficulty', 'Hard').click();
  await expect(page).toHaveURL(/topic=heap&difficulty=HARD$/);
  await expect(titles(page)).toHaveText(['Kth Largest Element']);
  await expect(chip(page, 'Difficulty', 'Hard')).toHaveAttribute('aria-pressed', 'true');

  await page.reload();
  await expect(rows(page)).toHaveCount(1);
  await expect(titles(page)).toHaveText(['Kth Largest Element']);
  await expect(topicSelect(page)).toHaveValue('heap');
  await expect(chip(page, 'Difficulty', 'Hard')).toHaveAttribute('aria-pressed', 'true');

  await topicSelect(page).selectOption('');
  await chip(page, 'Difficulty', 'All').click();
  await expect(page).toHaveURL(/\/me\/problems$/);
  await expect(rows(page)).toHaveCount(5);

  await chip(page, 'Status', 'Solved').click();
  await expect(page).toHaveURL(/\?status=SOLVED$/);
  await expect(titles(page)).toHaveText(['Two Sum']);
  await chip(page, 'Status', 'Attempted').click();
  await expect(titles(page)).toHaveText(['Group Anagrams']);
  await chip(page, 'Status', 'Not started').click();
  await expect(rows(page)).toHaveCount(3);
});

test('a link with filters opens the list already filtered', async ({ page }) => {
  await mockProblems(page, { statuses: { 'two-sum': 'SOLVED' } });
  await page.goto('/me/problems?topic=array&difficulty=EASY&status=SOLVED');
  await expect(rows(page)).toHaveCount(1);
  await expect(row(page, 'Two Sum')).toBeVisible();
  await expect(topicSelect(page)).toHaveValue('array');
  await expect(chip(page, 'Status', 'Solved')).toHaveAttribute('aria-pressed', 'true');
});

test('a topic in the address that no problem covers is taken as no topic filter', async ({ page }) => {
  await mockProblems(page, { statuses: { 'two-sum': 'SOLVED' } });
  await page.goto('/me/problems?topic=does-not-exist');
  await expect(rows(page)).toHaveCount(5);
  await expect(titles(page)).toHaveText(LEARNING_ORDER);
  await expect(topicSelect(page)).toHaveValue('');
  // The next change writes only filters that exist.
  await chip(page, 'Status', 'Solved').click();
  await expect(page).toHaveURL(/\/me\/problems\?status=SOLVED$/);
  await expect(titles(page)).toHaveText(['Two Sum']);
});

test('filters that match nothing show an empty state that clears them', async ({ page }) => {
  await mockProblems(page);
  await page.goto('/me/problems?difficulty=HARD&status=SOLVED');
  await expect(page.getByText('No problems match these filters.')).toBeVisible();
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL(/\/me\/problems$/);
  await expect(rows(page)).toHaveCount(5);
});

test('an empty catalogue and a failed load each say so', async ({ page }) => {
  await mockProblems(page, { problems: [] });
  await page.goto('/me/problems');
  await expect(page.getByText('No problems yet.')).toBeVisible();

  await page.route(`${API_BASE}/problems`, (route) =>
    route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } }),
  );
  await page.reload();
  await expect(page.getByRole('alert').filter({ hasText: 'Could not load the problems.' })).toBeVisible();
});

test('the status goes from not started to attempted to solved as the member submits', async ({ page }) => {
  await mockProblems(page, { fakeRunner: true });
  await page.goto('/me/problems');
  await expect(row(page, 'Two Sum')).toHaveAttribute('data-status', 'NOT_STARTED');

  const submit = async (code: string, verdict: string) => {
    await row(page, 'Two Sum').getByRole('link').click();
    await page.getByRole('textbox', { name: 'Code editor' }).fill(code);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByTestId('verdict')).toHaveText(verdict);
    await mainNav(page).getByRole('link', { name: 'Problems', exact: true }).click();
    await expect(page).toHaveURL(/\/me\/problems$/);
  };

  await submit(WRONG, 'Wrong Answer');
  await expect(row(page, 'Two Sum')).toHaveAttribute('data-status', 'ATTEMPTED');
  await expect(row(page, 'Two Sum')).toContainText('Attempted');
  await expect(page.getByTestId('problems-summary')).toHaveText('0 of 5 solved');

  await submit(CORRECT, 'Accepted');
  await expect(row(page, 'Two Sum')).toHaveAttribute('data-status', 'SOLVED');
  await expect(page.getByTestId('problems-summary')).toHaveText('1 of 5 solved');
  // Only the submitted problem changed.
  await expect(row(page, 'Group Anagrams')).toHaveAttribute('data-status', 'NOT_STARTED');
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('the list reads without horizontal scroll', async ({ page }) => {
    await mockProblems(page, { statuses: { 'two-sum': 'SOLVED' } });
    await page.goto('/me/problems');
    await expect(rows(page)).toHaveCount(5);
    await expect(row(page, 'Top K Frequent Elements')).toContainText('Arrays · Hash Maps · Heaps');
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await chip(page, 'Status', 'Solved').click();
    await expect(titles(page)).toHaveText(['Two Sum']);
  });

  test('a problem shows the statement and a notice in place of the editor, and loads no Python runtime', async ({ page }) => {
    // The real runner is in place here: nothing replaces it.
    await mockProblems(page);
    const runtimeRequests: string[] = [];
    page.on('request', (request) => {
      const { pathname } = new URL(request.url());
      if (pathname.startsWith('/workers/') || pathname.startsWith('/pyodide/')) runtimeRequests.push(pathname);
    });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
    await expect(page.getByText('Você recebe uma lista de inteiros')).toBeVisible();
    await expect(page.getByTestId('problem-example')).toHaveCount(1);
    await expect(page.getByTestId('computer-required')).toHaveText('Open this problem on a computer to write and run code.');
    await expect(page.getByRole('textbox', { name: 'Code editor' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.waitForLoadState('networkidle');
    expect(page.frames()).toHaveLength(1);
    expect(runtimeRequests).toEqual([]);

    // The same page on a computer-sized screen has the editor and asks for the runtime.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('textbox', { name: 'Code editor' })).toBeVisible();
    await expect(page.getByTestId('computer-required')).toHaveCount(0);
    await expect.poll(() => runtimeRequests).toContain('/workers/python-sandbox.html');
  });

  test('the past submissions stay readable: one opens with its verdict and code, and nothing is run', async ({ page }) => {
    const failedCase = {
      index: 1, args: [[3, 2, 4], 6], expected: [1, 2], caseOmitted: false, caseOmittedReason: null,
      actual: [], actualOmitted: false, error: null,
    };
    const { requests } = await mockProblems(page, {
      fakeRunner: true,
      submissions: [
        past({ id: 'p2', verdict: 'ACCEPTED', code: CORRECT }),
        past({ id: 'p1', verdict: 'WRONG_ANSWER', code: WRONG, passed: 1, failedCase }),
      ],
    });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('computer-required')).toBeVisible();
    const history = page.getByTestId('submission-row');
    await expect(history).toHaveCount(2);
    await expect(page.getByTestId('submission-result')).toHaveCount(0);
    // Only the list of submissions is loaded until one is opened.
    expect(requests.filter((r) => r.includes('/submissions/') || r.endsWith('/cases'))).toEqual([]);

    await history.nth(1).click();
    await expect(page.getByTestId('verdict')).toHaveText('Wrong Answer');
    await expect(page.getByTestId('failed-case')).toContainText('[1, 2]');
    await expect(page.getByTestId('submission-code')).toHaveText(WRONG);
    await expect(history.nth(1)).toHaveAttribute('aria-current', 'true');

    await history.nth(0).click();
    await expect(page.getByTestId('verdict')).toHaveText('Accepted');
    await expect(page.getByTestId('submission-code')).toHaveText(CORRECT);

    // Reading replaces nothing: there is no editor, no confirmation and no run.
    // The official solution is not offered here, and opening the page is not recorded.
    await expect(page.getByRole('region', { name: 'Solution' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Solution' })).toHaveCount(0);
    await page.waitForLoadState('networkidle');
    expect(requests.filter((r) => r.endsWith('/progress') || r.endsWith('/solution'))).toEqual([]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Code editor' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toHaveCount(0);
    expect(requests.filter((r) => r.endsWith('/cases') || r.startsWith('POST'))).toEqual([]);
    expect(await counters(page)).toMatchObject({ runs: 0, prepared: 0 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});

const editor = (page: Page) => page.getByRole('textbox', { name: 'Code editor' });

test('at 800px the page has a working editor, Run and Submit in one column', async ({ page }) => {
  const { requests } = await mockProblems(page, { fakeRunner: true });
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/me/problems/two-sum');
  await expect(editor(page)).toBeVisible();
  await expect(page.getByTestId('computer-required')).toHaveCount(0);
  // With the editor comes the Solution section, and the open is recorded.
  await expect(page.getByRole('button', { name: 'Solution' })).toBeVisible();
  await expect.poll(() => requests).toContain('POST /problems/two-sum/progress');
  // One column: the editor sits below the statement.
  const statement = await page.getByRole('article', { name: 'Statement' }).boundingBox();
  const editorBox = await page.getByRole('region', { name: 'Editor' }).boundingBox();
  expect(editorBox!.y).toBeGreaterThanOrEqual(statement!.y + statement!.height);
  // Below the two-column layout the interpreter is not warmed up: it loads on the first Run.
  expect(await counters(page)).toMatchObject({ prepared: 0, runs: 0 });

  await editor(page).fill(CORRECT);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(page.getByTestId('case-result')).toHaveCount(1);
  await expect(page.getByTestId('case-result').first()).toContainText('Passed');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByTestId('verdict')).toHaveText('Accepted');
  await expect(page.getByTestId('submission-row')).toHaveCount(1);
  expect(await counters(page)).toMatchObject({ runs: 2 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('the gate sits at 768px: one pixel below it the notice replaces the editor', async ({ page }) => {
  await mockProblems(page, { fakeRunner: true });
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto('/me/problems/two-sum');
  await expect(editor(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solution' })).toBeVisible();
  await page.setViewportSize({ width: 767, height: 900 });
  await expect(page.getByTestId('computer-required')).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Solution' })).toHaveCount(0);
});

test('code typed in the editor is still there after the window narrows and widens again', async ({ page }) => {
  await mockProblems(page, { fakeRunner: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/me/problems/two-sum');
  await editor(page).fill(CORRECT);
  // The runner is warmed up and held while the editor is shown. (The development
  // build mounts effects twice, so the counts are compared, not fixed.)
  const shown = await counters(page);
  expect(shown.prepared).toBe(shown.disposed + 1);

  await page.setViewportSize({ width: 600, height: 800 });
  await expect(page.getByTestId('computer-required')).toBeVisible();
  await expect(editor(page)).toHaveCount(0);
  // Leaving the editor layout releases the runner and does not warm it up again.
  await expect.poll(() => counters(page)).toMatchObject({ prepared: shown.prepared, disposed: shown.prepared });

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByTestId('computer-required')).toHaveCount(0);
  await expect(editor(page)).toHaveText(/return solve\(nums, target\)\s+# correct/);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByTestId('verdict')).toHaveText('Accepted');
});

test('a submit still preparing when the editor goes away does not start a run', async ({ page }) => {
  const { requests, batteryGate } = await mockProblems(page, { fakeRunner: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/me/problems/two-sum');
  await editor(page).fill(CORRECT);
  batteryGate.hold = true;
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect.poll(() => requests).toContain('GET /problems/two-sum/cases');

  await page.setViewportSize({ width: 600, height: 800 });
  await expect(page.getByTestId('computer-required')).toBeVisible();
  batteryGate.hold = false;
  batteryGate.release();

  // The cases arrive on the narrow layout: nothing runs, nothing is stored, the runner stays released.
  await expect(page.getByTestId('submission-row')).toHaveCount(0);
  await expect(page.getByText('No submissions yet.')).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(requests.filter((r) => r === 'POST /problems/two-sum/submissions')).toEqual([]);
  const released = await counters(page);
  expect(released.runs).toBe(0);
  expect(released.disposed).toBe(released.prepared);

  // Back on the editor layout the page says the run did not happen, and Submit works again.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('alert').filter({ hasText: 'The run was stopped' })).toBeVisible();
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(page.getByTestId('verdict')).toHaveText('Accepted');
});
