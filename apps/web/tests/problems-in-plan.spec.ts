import { expect, test, type Locator, type Page, type Request } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

type Linked = {
  slug: string; status: 'NOT_STARTED' | 'ATTEMPTED' | 'SOLVED'; submissions: number;
  acceptedAtSubmission: number | null; solvedAfterViewingSolution: boolean;
};
const linked = (o: Partial<Linked> = {}): Linked => ({
  slug: 'two-sum', status: 'NOT_STARTED', submissions: 0, acceptedAtSubmission: null, solvedAfterViewingSolution: false, ...o,
});

const TWO_SUM_URL = 'https://leetcode.com/problems/two-sum/';
const VIDEO_URL = 'https://www.youtube.com/watch?v=abc';

// Two items of the week's plan: one whose material has a problem on the platform, one without.
const homeItem = (o: Record<string, unknown>) => ({
  planId: 'plan-1', format: 'PROBLEM', estimatedMinutes: 30, topic: { slug: 'hashing', label: 'Hashing' },
  outcome: 'PENDING', skippable: false, scheduledMinutes: 30, carriedFromItemId: null, ...o,
});
const withProblem = (problem: Linked | null) =>
  homeItem({ id: 'item-two-sum', order: 1, title: 'LeetCode 1 — Two Sum', url: TWO_SUM_URL, scheduledAt: '2026-04-17T19:00:00Z', problem });
const withoutProblem = homeItem({
  id: 'item-video', order: 2, title: 'Hash tables explained', format: 'VIDEO', url: VIDEO_URL, scheduledAt: '2026-04-17T20:00:00Z', problem: null,
});

const itemDetail = (id: string, problem: Linked | null | undefined) => {
  const base = id === 'item-video' ? withoutProblem : withProblem(null);
  return {
    id, planId: 'plan-1', order: base.order, outcome: 'PENDING', skippable: false, reflection: null, completedAt: null,
    scheduledAt: base.scheduledAt, scheduledMinutes: 30,
    libraryItem: {
      id: `lib-${id}`, title: base.title, description: null, url: base.url, format: base.format,
      estimatedMinutes: 30, topic: base.topic,
    },
    // An API that predates the field sends none.
    ...(problem === undefined ? {} : { problem }),
    carriedFrom: null,
  };
};

const STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass\n';
const CORRECT = 'def two_sum(nums, target):\n    return solve(nums, target)  # correct';
const WRONG = 'def two_sum(nums, target):\n    return [0, 1]';
const problem = {
  slug: 'two-sum', title: 'Two Sum', language: 'python', statement: 'Devolva os dois índices em ordem crescente.',
  functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: STARTER, comparison: 'EXACT', difficulty: 'EASY', sourceUrl: TWO_SUM_URL,
  examples: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
  ],
};

type Stored = { id: string; verdict: string; createdAt: string } & Record<string, unknown>;

/**
 * Stands in for the API. The linked problem served with the plan item follows
 * the submissions stored during the test, as the API derives it.
 */
type HeroState = 'now' | 'up_next' | 'running_late';
type MockOptions = {
  problem?: Linked | null;
  legacyItem?: boolean;
  /** Which hero the home shows; "up_next" when omitted. */
  hero?: HeroState;
  /** The hero shows the item whose material has no problem. */
  heroWithoutProblem?: boolean;
};

async function mockPlan(page: Page, options: MockOptions = {}) {
  const initial = options.problem === undefined ? linked() : options.problem;
  const submissions: Stored[] = [];
  const current = (): Linked | null => {
    if (!initial || submissions.length === 0) return initial;
    const total = initial.submissions + submissions.length;
    // Oldest first: the position of the first accepted one.
    const firstAccepted = [...submissions].reverse().findIndex((s) => s.verdict === 'ACCEPTED');
    const acceptedAtSubmission =
      initial.acceptedAtSubmission ?? (firstAccepted === -1 ? null : initial.submissions + firstAccepted + 1);
    return {
      ...initial, submissions: total, acceptedAtSubmission,
      status: acceptedAtSubmission !== null ? 'SOLVED' : 'ATTEMPTED',
    };
  };
  await page.addInitScript(() => {
    localStorage.setItem('ics_access_token', 'plan-token');
    type Execution = { actual: unknown; stdout: string; error: string | null; timedOut: boolean; elapsedMs: number };
    const answers: Record<string, unknown> = { '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2], '[[3,3],6]': [0, 1] };
    // The fake runner never executes anything: a marker in the code picks the canned answers.
    (window as unknown as { __icsCodeRunner: unknown }).__icsCodeRunner = {
      async run(request: {
        code: string; cases: { args: unknown[] }[]; stopWhen?: (execution: Execution, index: number) => boolean;
      }): Promise<Execution[]> {
        const executions: Execution[] = [];
        for (const [index, c] of request.cases.entries()) {
          const actual = request.code.includes('# correct') ? answers[JSON.stringify(c.args)] : [0, 1];
          const execution = { actual, stdout: '', error: null, timedOut: false, elapsedMs: 1 };
          executions.push(execution);
          if (request.stopWhen?.(execution, index)) break;
        }
        return executions;
      },
      dispose() {},
    };
  });
  const requests: Request[] = [];
  await page.route(`${API_BASE}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push(req);
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/me/home') {
      const first = withProblem(current());
      return route.fulfill({
        json: {
          hero: { state: options.hero ?? 'up_next', item: options.heroWithoutProblem ? withoutProblem : first, minutesUntil: 30, minutesLate: 30 },
          today: [first, withoutProblem], late: [], days: [],
          unscheduled: [], streak: { current: 1, last7: [false, false, false, false, false, false, true] },
          carryOverReflection: null, topicCoverage: [], studyTime: null,
        },
      });
    }
    if (path === '/me/item/item-two-sum') {
      return route.fulfill({ json: itemDetail('item-two-sum', options.legacyItem ? undefined : current()) });
    }
    if (path === '/me/item/item-video') return route.fulfill({ json: itemDetail('item-video', null) });
    if (path === '/problems/two-sum') return route.fulfill({ json: problem });
    if (path === '/problems/two-sum/cases') {
      return route.fulfill({ json: { hash: 'a'.repeat(64), cases: [...problem.examples, { args: [[3, 3], 6], expected: [0, 1] }] } });
    }
    if (path === '/problems/two-sum/progress') {
      return route.fulfill({ status: 201, json: { firstOpenedAt: '2026-04-17T18:00:00Z', solutionViewedAt: null, firstSolvedAt: null } });
    }
    if (path === '/problems/two-sum/submissions') {
      if (req.method() === 'GET') {
        return route.fulfill({
          json: submissions.map(({ id, language, verdict, passed, total, elapsedMs, createdAt }) => ({
            id, language, verdict, passed, total, elapsedMs, createdAt,
          })),
        });
      }
      const { batteryHash: _sent, ...body } = req.postDataJSON() as Record<string, unknown> & { failedCase: { index: number } | null };
      const failedCase = body.failedCase && {
        ...body.failedCase, args: problem.examples[0].args, expected: problem.examples[0].expected,
        caseOmitted: false, caseOmittedReason: null,
      };
      const created = {
        ...body, failedCase, id: `new-${submissions.length + 1}`, evaluatedBy: 'BROWSER', verified: false,
        createdAt: new Date().toISOString(),
      } as Stored;
      submissions.unshift(created);
      return route.fulfill({ status: 201, json: created });
    }
    return route.fulfill({ json: {} });
  });
  return requests;
}

const pathOf = (r: Request) => new URL(r.url()).pathname;
/** Requests that would change the outcome of a plan item. */
const outcomeWrites = (requests: Request[]) => requests.filter((r) => r.method() !== 'GET' && /\/items\/[^/]+\/outcome$/.test(pathOf(r)));
const solveHere = (scope: Page | Locator) => scope.getByRole('link', { name: /Solve here/ });
const progressLine = (page: Page) => page.getByTestId('problem-progress');
const backToItem = (page: Page) => page.getByRole('link', { name: 'Back to plan item' });
const note = (page: Page) => page.getByTestId('plan-item-note');
const FROM_ITEM = '/me/problems/two-sum?from=item%3Aitem-two-sum';
const hero = (page: Page) => page.getByTestId('current-focus');
const planRow = (page: Page) => page.getByTestId('plan-row');

async function submitCode(page: Page, code: string) {
  await page.getByRole('textbox', { name: 'Code editor' }).fill(code);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
}

test.describe('Problem in the weekly plan', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
  });

  test('the item page offers "Solve here" beside the original link and shows the progress', async ({ page }) => {
    await mockPlan(page);
    await page.goto('/me/item/item-two-sum');
    await expect(page.getByRole('link', { name: 'Open on LeetCode' })).toHaveAttribute('href', TWO_SUM_URL);
    await expect(solveHere(page)).toHaveAttribute('href', FROM_ITEM);
    await expect(progressLine(page)).toHaveText('Not started');
    // The two actions sit on one line.
    const external = await page.getByRole('link', { name: 'Open on LeetCode' }).boundingBox();
    const solve = await solveHere(page).boundingBox();
    expect(solve?.y).toBe(external?.y);
    expect(solve?.x).toBeGreaterThan(external!.x);
  });

  for (const [name, problemState, line] of [
    ['an attempt', linked({ status: 'ATTEMPTED', submissions: 1 }), 'Attempted · 1 submission'],
    ['several attempts', linked({ status: 'ATTEMPTED', submissions: 3 }), 'Attempted · 3 submissions'],
    ['a solve', linked({ status: 'SOLVED', submissions: 5, acceptedAtSubmission: 2 }), 'Accepted in 2 submissions'],
    [
      'a solve after the solution was viewed',
      linked({ status: 'SOLVED', submissions: 1, acceptedAtSubmission: 1, solvedAfterViewingSolution: true }),
      'Accepted in 1 submission, after viewing the solution',
    ],
  ] as const) {
    test(`the item page describes ${name}`, async ({ page }) => {
      await mockPlan(page, { problem: problemState });
      await page.goto('/me/item/item-two-sum');
      await expect(progressLine(page)).toHaveText(line);
    });
  }

  test('an item whose material has no problem shows nothing new', async ({ page }) => {
    await mockPlan(page);
    await page.goto('/me/item/item-video');
    await expect(page.getByRole('link', { name: 'Open on Video' })).toHaveAttribute('href', VIDEO_URL);
    await expect(solveHere(page)).toHaveCount(0);
    await expect(progressLine(page)).toHaveCount(0);
    await expect(page.getByRole('region', { name: 'Problem' })).toHaveCount(0);
  });

  test('an item served without the field shows nothing new', async ({ page }) => {
    await mockPlan(page, { legacyItem: true });
    await page.goto('/me/item/item-two-sum');
    await expect(page.getByRole('link', { name: 'Open on LeetCode' })).toBeVisible();
    await expect(solveHere(page)).toHaveCount(0);
    await expect(progressLine(page)).toHaveCount(0);
  });

  test('the plan list offers "Solve here" only on the row whose material has a problem', async ({ page }) => {
    await mockPlan(page);
    await page.goto('/me');
    const row = planRow(page);
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('LeetCode 1 — Two Sum');
    await expect(page.getByRole('main').getByRole('link', { name: /Solve here/ })).toHaveCount(2); // the row and the hero
    await expect(row.getByRole('link', { name: /Solve here/ })).toHaveText('Solve here');
    await expect(row.getByRole('link', { name: 'Solve here: LeetCode 1 — Two Sum' })).toHaveAttribute('href', FROM_ITEM);
    // The row itself still opens the item.
    await row.getByRole('button', { name: /LeetCode 1 — Two Sum/ }).click();
    await expect(page).toHaveURL(/\/me\/item\/item-two-sum$/);
  });

  test('"Solve here" in the plan list opens the problem, with the way back to the item', async ({ page }) => {
    await mockPlan(page);
    await page.goto('/me');
    await solveHere(planRow(page)).click();
    await expect(page).toHaveURL(/\/me\/problems\/two-sum\?from=item%3Aitem-two-sum$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
    await backToItem(page).click();
    await expect(page).toHaveURL(/\/me\/item\/item-two-sum$/);
  });

  for (const width of [320, 390]) {
    test(`the plan row keeps "Solve here" as an icon at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await mockPlan(page);
      await page.goto('/me');
      const link = solveHere(planRow(page));
      await expect(link).toBeVisible();
      // The words are not shown; the name and the touch target stay.
      await expect(link.getByText('Solve here')).toBeHidden();
      await expect(link).toHaveAccessibleName('Solve here: LeetCode 1 — Two Sum');
      await expect(link).toHaveAttribute('href', FROM_ITEM);
      const box = (await link.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeLessThan(60);
      // The title keeps the room beside it.
      const title = (await planRow(page).getByText('LeetCode 1 — Two Sum').boundingBox())!;
      expect(title.x + title.width).toBeLessThanOrEqual(box.x);
      expect(title.width).toBeGreaterThan(width * 0.4);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  for (const state of ['now', 'up_next', 'running_late'] as const) {
    test(`the hero offers a neutral "Solve here" after its action: ${state}`, async ({ page }) => {
      await mockPlan(page, { hero: state });
      await page.goto('/me');
      const cta = hero(page).getByRole('link', { name: { now: 'Start study', up_next: 'Open', running_late: 'Catch up' }[state] });
      const link = solveHere(hero(page));
      await expect(cta).toHaveAttribute('href', '/me/item/item-two-sum');
      await expect(link).toHaveAttribute('href', FROM_ITEM);
      await expect(link).toHaveText('Solve here');
      // After the action, on its line, and not filled like it.
      const [ctaBox, linkBox] = [(await cta.boundingBox())!, (await link.boundingBox())!];
      expect(linkBox.x).toBeGreaterThanOrEqual(ctaBox.x + ctaBox.width);
      expect(linkBox.y).toBe(ctaBox.y);
      expect(linkBox.height).toBe(ctaBox.height);
      const background = (l: Locator) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await background(link)).not.toBe(await background(cta));
      await expect(link).toHaveCSS('border-top-width', '1px');
      await expect(link).toHaveCSS('box-shadow', 'none');
      await link.click();
      await expect(page).toHaveURL(/\/me\/problems\/two-sum\?from=item%3Aitem-two-sum$/);
    });
  }

  test('the hero of an item with no problem has its action alone', async ({ page }) => {
    await mockPlan(page, { heroWithoutProblem: true });
    await page.goto('/me');
    await expect(hero(page).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/me/item/item-video');
    await expect(hero(page).getByRole('link')).toHaveCount(1);
  });

  test('the hero stacks "Solve here" under its action on a phone-sized screen', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    await mockPlan(page);
    await page.goto('/me');
    const [ctaBox, linkBox] = [
      (await hero(page).getByRole('link', { name: 'Open' }).boundingBox())!,
      (await solveHere(hero(page)).boundingBox())!,
    ];
    expect(linkBox.y).toBeGreaterThanOrEqual(ctaBox.y + ctaBox.height);
    expect(linkBox.width).toBe(ctaBox.width);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test('"Solve here" stays on a phone-sized screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockPlan(page);
    await page.goto('/me/item/item-two-sum');
    await expect(solveHere(page)).toBeVisible();
    await solveHere(page).click();
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect(backToItem(page)).toBeVisible();
  });

  test('the problem page opened on its own has no link to a plan item', async ({ page }) => {
    await mockPlan(page);
    await page.goto('/me/problems/two-sum');
    await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
    await expect(backToItem(page)).toHaveCount(0);
    await submitCode(page, CORRECT);
    await expect(page.getByTestId('verdict')).toHaveText('Accepted');
    await expect(note(page)).toHaveCount(0);
  });

  for (const from of [
    'item:', 'item-two-sum', 'plan:item-two-sum', 'item:a/b', 'item:../settings', 'item://example.com',
    'item:https://example.com', 'javascript:alert(1)', `item:${'a'.repeat(65)}`, 'item:a b',
  ]) {
    test(`a "from" of another shape is ignored: ${from.slice(0, 30)}`, async ({ page }) => {
      await mockPlan(page);
      await page.goto(`/me/problems/two-sum?from=${encodeURIComponent(from)}`);
      await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
      await expect(backToItem(page)).toHaveCount(0);
      await submitCode(page, CORRECT);
      await expect(page.getByTestId('verdict')).toHaveText('Accepted');
      await expect(note(page)).toHaveCount(0);
    });
  }

  test('an Accepted from a plan item invites the member to set the outcome and changes nothing', async ({ page }) => {
    const requests = await mockPlan(page);
    await page.goto('/me/item/item-two-sum');
    await solveHere(page).click();
    await expect(backToItem(page)).toHaveAttribute('href', '/me/item/item-two-sum');
    await expect(note(page)).toHaveCount(0);

    // A submission that is not accepted brings no invitation.
    await submitCode(page, WRONG);
    await expect(page.getByTestId('verdict')).toHaveText('Wrong Answer');
    await expect(note(page)).toHaveCount(0);

    await submitCode(page, CORRECT);
    await expect(page.getByTestId('verdict')).toHaveText('Accepted');
    await expect(note(page)).toBeVisible();
    const toItem = note(page).getByRole('link', { name: 'set the outcome of the plan item' });
    await expect(toItem).toHaveAttribute('href', '/me/item/item-two-sum');
    expect(outcomeWrites(requests)).toEqual([]);

    // Back on the item: the progress is up to date and the outcome is still the member's to set.
    await toItem.click();
    await expect(page).toHaveURL(/\/me\/item\/item-two-sum$/);
    await expect(progressLine(page)).toHaveText('Accepted in 2 submissions');
    await expect(page.getByRole('button', { name: 'How did it go?' })).toBeVisible();
    await expect(page.getByTestId('item-focus-header')).not.toContainText('Marked');
    expect(outcomeWrites(requests)).toEqual([]);
  });

  test('a past accepted submission opened from the history brings no invitation', async ({ page }) => {
    await mockPlan(page);
    await page.goto(FROM_ITEM);
    await submitCode(page, CORRECT);
    await expect(note(page)).toBeVisible();
    await submitCode(page, WRONG);
    await expect(page.getByTestId('verdict')).toHaveText('Wrong Answer');
    await expect(note(page)).toHaveCount(0);
    await page.locator('[data-testid="submission-row"][data-verdict="ACCEPTED"]').click();
    await expect(page.getByText('Showing a past submission. Its code is in the editor.')).toBeVisible();
    await expect(page.getByTestId('verdict')).toHaveText('Accepted');
    await expect(note(page)).toHaveCount(0);
  });
});
