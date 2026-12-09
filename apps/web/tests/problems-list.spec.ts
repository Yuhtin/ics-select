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

const STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    pass\n';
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
};

async function mockProblems(page: Page, options: MockOptions = {}) {
  // Verdicts the member received per slug: what the list status is derived from.
  const verdicts = new Map<string, string[]>();
  await page.addInitScript(() => localStorage.setItem('ics_access_token', 'problems-token'));
  if (options.fakeRunner) {
    await page.addInitScript(() => {
      const answers: Record<string, unknown> = { '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2] };
      type Execution = { actual: unknown; stdout: string; error: null; timedOut: boolean; elapsedMs: number };
      // Injected through the CodeRunner seam: nothing is executed.
      (window as unknown as { __icsCodeRunner: unknown }).__icsCodeRunner = {
        async run(request: {
          code: string;
          cases: { args: unknown[] }[];
          stopWhen?: (execution: Execution, index: number) => boolean;
        }) {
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
  await page.route(`${API_BASE}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/problems') {
      return route.fulfill({ json: (options.problems ?? catalogue).map((p) => ({ ...p, status: statusOf(p.slug) })) });
    }
    if (path === '/problems/two-sum') return route.fulfill({ json: twoSum });
    if (path === '/problems/two-sum/cases') return route.fulfill({ json: { hash: 'a'.repeat(64), cases: battery } });
    if (path === '/problems/two-sum/submissions') {
      if (req.method() === 'GET') return route.fulfill({ json: [] });
      const { batteryHash: _sent, ...body } = req.postDataJSON();
      verdicts.set('two-sum', [...(verdicts.get('two-sum') ?? []), body.verdict]);
      const failedCase = body.failedCase && {
        ...body.failedCase, ...battery[body.failedCase.index], caseOmitted: false, caseOmittedReason: null,
      };
      return route.fulfill({
        status: 201,
        json: {
          ...body, failedCase, id: `s${verdicts.get('two-sum')!.length}`, evaluatedBy: 'BROWSER', verified: false,
          createdAt: new Date().toISOString(),
        },
      });
    }
    return route.fulfill({ json: {} });
  });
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

test('the mobile navigation shows Problems and fits the screen', async ({ page }) => {
  await mockProblems(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/me/problems');
  await expect(page.getByTestId('member-rail')).toBeHidden();
  const nav = mainNav(page);
  const link = nav.getByRole('link', { name: 'Problems', exact: true });
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute('aria-current', 'page');
  for (const name of ['Today', 'Calendar', 'Problems', 'Cohort', 'Opportunities', 'Profile']) {
    const box = await nav.getByRole('link', { name, exact: true }).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
});
