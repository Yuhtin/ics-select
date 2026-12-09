import { expect, test, type Page } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

const problem = {
  slug: 'two-sum', title: 'Two Sum', language: 'python',
  statement: 'Você recebe uma lista de inteiros `nums` e um inteiro `target`.\n\nDevolva os dois índices em ordem crescente.',
  functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]',
  starterCode: 'def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass',
  hints: [], comparison: 'EXACT', constraints: null, difficulty: 'EASY',
  sourceUrl: 'https://leetcode.com/problems/two-sum/',
  examples: [{ args: [[2, 7, 11, 15], 9], expected: [0, 1] }],
};

const STARTED = new Date('2026-12-09T15:00:00Z');

type Options = {
  /** The member's active seconds on the problem as the API returns them. */
  activeSeconds?: number;
  /** How many pulses answer 500 before one is accepted. */
  pulseFailures?: number;
  /** Pulses are never answered. */
  pulsesHang?: boolean;
  /** The account request answers 500. */
  accountFails?: boolean;
  viewport?: { width: number; height: number };
};

const BATTERY = [{ args: [[2, 7, 11, 15], 9], expected: [0, 1] }];

/**
 * Opens the problem with the page's clock under the test's control. Returns
 * the seconds of every pulse the page sent, in order; the requests that write
 * or load cases, in order; and the stand-in for the API's stored time.
 */
async function openProblem(page: Page, options: Options = {}) {
  const pulses: number[] = [];
  const log: string[] = [];
  const api = {
    /** What the API returns as the member's active seconds. */
    activeSeconds: options.activeSeconds ?? 0,
    /** While set, loads of the problem wait for it. */
    hold: null as Promise<void> | null,
    problemLoads: 0,
    listLoads: 0,
  };
  let failuresLeft = options.pulseFailures ?? 0;
  await page.setViewportSize(options.viewport ?? { width: 1280, height: 800 });
  await page.addInitScript(() => {
    localStorage.setItem('ics_access_token', 'problems-token');
    // The page never loads the interpreter here.
    (window as unknown as { __icsCodeRunner: unknown }).__icsCodeRunner = {
      // Every case returns the answer of the example.
      run: async (request: { cases: unknown[] }) =>
        request.cases.map(() => ({ actual: [0, 1], stdout: '', error: null, timedOut: false, elapsedMs: 1 })),
      dispose() {},
    };
  });
  await page.route(`${API_BASE}/**`, async (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    if (path.startsWith('/problems/two-sum/') && (req.method() === 'POST' || path.endsWith('/cases'))) {
      log.push(`${req.method()} ${path}`);
    }
    if (path === '/me') {
      if (options.accountFails) return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } });
      return route.fulfill({ json: member });
    }
    if (path === '/problems') {
      api.listLoads += 1;
      return route.fulfill({ json: [] });
    }
    if (path === '/problems/two-sum') {
      api.problemLoads += 1;
      await api.hold;
      return route.fulfill({ json: { ...problem, activeSeconds: api.activeSeconds } });
    }
    if (path === '/problems/two-sum/cases') return route.fulfill({ json: { hash: 'a'.repeat(64), cases: BATTERY } });
    if (path === '/problems/two-sum/activity' && req.method() === 'POST') {
      pulses.push((req.postDataJSON() as { seconds: number }).seconds);
      // Left unanswered until the test ends.
      if (options.pulsesHang) return;
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } });
      }
      return route.fulfill({ status: 204, body: '' });
    }
    if (path === '/problems/two-sum/progress') {
      return route.fulfill({ status: 201, json: { firstOpenedAt: STARTED.toISOString(), solutionViewedAt: null, firstSolvedAt: null } });
    }
    if (path === '/problems/two-sum/submissions' && req.method() === 'POST') {
      const body = req.postDataJSON() as Record<string, unknown>;
      return route.fulfill({
        status: 201,
        json: {
          id: 'new-1', language: 'python', verdict: body.verdict, passed: body.passed, total: body.total,
          elapsedMs: body.elapsedMs, createdAt: STARTED.toISOString(), code: body.code, failedCase: null,
          evaluatedBy: 'BROWSER', verified: false,
        },
      });
    }
    if (path === '/problems/two-sum/submissions') return route.fulfill({ json: [] });
    return route.fulfill({ json: {} });
  });
  await page.clock.install({ time: STARTED });
  await page.goto('/me/problems/two-sum');
  await expect(page.getByRole('heading', { name: 'Two Sum' })).toBeVisible();
  return { pulses, log, api };
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Code editor' });
const timeLine = (page: Page) => page.getByTestId('problem-time');

/** From here the page's time moves only when the test advances it. */
async function takeTheClock(page: Page) {
  await page.clock.pauseAt(new Date(STARTED.getTime() + 60 * 60_000));
}

/** A key pressed in the page: an interaction, wherever the focus is. */
const pressKey = (page: Page) => page.keyboard.press('Shift');

/** Advances `seconds` with a key pressed every 10 seconds. */
async function work(page: Page, seconds: number) {
  for (let elapsed = 0; elapsed < seconds; elapsed += 10) {
    await pressKey(page);
    await page.clock.runFor(Math.min(10, seconds - elapsed) * 1000);
  }
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

/**
 * The line with the member's time, read after the page's pending timers ran:
 * with the clock held, the page learns of a delivered pulse on its next timer.
 */
async function expectTime(page: Page, text: string) {
  await expect(async () => {
    await page.clock.runFor(20);
    await expect(timeLine(page)).toHaveText(text, { timeout: 500 });
  }).toPass({ timeout: 5_000 });
}
/** Messages shown to the member; the framework's own empty announcer is not one. */
const alerts = (page: Page) => page.getByRole('alert').filter({ hasText: /\S/ });

test.describe('time on a problem', () => {
  test('shows the stored time in whole minutes, with no seconds', async ({ page }) => {
    await openProblem(page, { activeSeconds: 18 * 60 + 5 });
    await expect(editor(page)).toBeVisible();
    await expectTime(page, 'Time on this problem · 18 min');
    // The number is set in the monospaced face.
    const family = await timeLine(page).locator('span').evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toMatch(/mono/i);
  });

  test('shows no time line while the member has less than a minute', async ({ page }) => {
    await openProblem(page, { activeSeconds: 42 });
    await expect(editor(page)).toBeVisible();
    await expect(timeLine(page)).toHaveCount(0);
  });

  test('sends a pulse every 30 seconds of activity and the line follows the delivered time', async ({ page }) => {
    const { pulses } = await openProblem(page, { activeSeconds: 18 * 60 + 5 });
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 35);
    await expect.poll(() => pulses).toEqual([30]);
    // 18 min 35 s: still 18 whole minutes.
    await expectTime(page, 'Time on this problem · 18 min');
    await work(page, 30);
    await expect.poll(() => pulses).toEqual([30, 30]);
    await expectTime(page, 'Time on this problem · 19 min');
  });

  test('typing, clicking, scrolling and moving the pointer each count as activity', async ({ page }) => {
    // Short enough for the page to scroll.
    const { pulses } = await openProblem(page, { viewport: { width: 1280, height: 500 } });
    await editor(page).click();
    await takeTheClock(page);
    // Each interaction is followed by ten minutes with no other: it counts its five minutes.
    await page.keyboard.type('x');
    await page.clock.runFor(10 * 60_000);
    await expect.poll(() => sum(pulses)).toBe(300);
    await page.mouse.click(640, 250);
    await page.clock.runFor(10 * 60_000);
    await expect.poll(() => sum(pulses)).toBe(600);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await page.clock.runFor(10 * 60_000);
    await expect.poll(() => sum(pulses)).toBe(900);
    // Reading: only the pointer moves, over the statement.
    await page.mouse.move(300, 200, { steps: 5 });
    await page.clock.runFor(10 * 60_000);
    await expect.poll(() => sum(pulses)).toBe(1200);
  });

  test('counts nothing before the first interaction and stops 5 minutes after the last one', async ({ page }) => {
    const { pulses } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await page.clock.runFor(5 * 60_000);
    expect(pulses).toEqual([]);

    await pressKey(page);
    await page.clock.runFor(15 * 60_000);
    await expect.poll(() => pulses).toEqual(Array.from({ length: 10 }, () => 30));
    await expectTime(page, 'Time on this problem · 5 min');

    await pressKey(page);
    await page.clock.runFor(35_000);
    // One more pulse, with the whole seconds counted when it was due.
    await expect.poll(() => pulses.length).toBe(11);
    expect(pulses[10]).toBeGreaterThanOrEqual(30);
    expect(pulses[10]).toBeLessThanOrEqual(35);
  });

  test('counts nothing while the tab is hidden', async ({ page }) => {
    const { pulses } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    const setVisibility = (state: 'visible' | 'hidden') =>
      page.evaluate((value) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
        document.dispatchEvent(new Event('visibilitychange'));
      }, state);
    await setVisibility('hidden');
    await work(page, 120);
    expect(pulses).toEqual([]);
    await setVisibility('visible');
    await work(page, 35);
    await expect.poll(() => pulses).toEqual([30]);
  });

  test('sends the seconds counted so far when the page is left', async ({ page }) => {
    const { pulses } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    expect(pulses).toEqual([]);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await expect.poll(() => pulses).toEqual([12]);
  });

  test('sends the seconds counted so far when the member goes to another page of the app', async ({ page }) => {
    const { pulses } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    await page.clock.resume();
    await page.getByRole('link', { name: 'Problems' }).first().click();
    await expect(page).toHaveURL(/\/me\/problems$/);
    // One pulse: the 12 seconds, plus what passed on the running clock until the click.
    await expect.poll(() => pulses).toHaveLength(1);
    expect(pulses[0]).toBeGreaterThanOrEqual(12);
    expect(pulses[0]).toBeLessThanOrEqual(20);
  });

  test('a pulse that fails shows nothing and its seconds go with the next one', async ({ page }) => {
    const { pulses } = await openProblem(page, { pulseFailures: 1 });
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 35);
    await expect.poll(() => pulses).toEqual([30]);
    await expect(alerts(page)).toHaveCount(0);
    await expect(timeLine(page)).toHaveCount(0);
    // Run still answers while pulses fail.
    await expect(page.getByRole('button', { name: 'Run' })).toBeEnabled();

    await work(page, 30);
    await expect.poll(() => pulses).toEqual([30, 60]);
    await expectTime(page, 'Time on this problem · 1 min');
    await expect(alerts(page)).toHaveCount(0);
  });

  test('below 768px there is no time line and no pulse', async ({ page }) => {
    const { pulses } = await openProblem(page, { activeSeconds: 18 * 60 + 5, viewport: { width: 600, height: 800 } });
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect(timeLine(page)).toHaveCount(0);
    await takeTheClock(page);
    await work(page, 120);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.clock.runFor(5_000);
    expect(pulses).toEqual([]);
  });

  test('a page narrowed below 768px sends what it counted and then stops', async ({ page }) => {
    const { pulses } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    await page.setViewportSize({ width: 600, height: 800 });
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect.poll(() => pulses).toEqual([12]);
    await work(page, 120);
    expect(pulses).toEqual([12]);
  });

  test('sends no pulse while the member is not known', async ({ page }) => {
    const { pulses } = await openProblem(page, { accountFails: true });
    await expect(page.getByTestId('editor-pending')).toBeVisible();
    await takeTheClock(page);
    await work(page, 120);
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.clock.runFor(5_000);
    expect(pulses).toEqual([]);
  });

  test('Submit sends the time counted so far before it runs the cases', async ({ page }) => {
    const { pulses, log } = await openProblem(page);
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    expect(pulses).toEqual([]);
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Accepted').first()).toBeVisible();
    // The pulse is answered before the cases are loaded and the result is stored.
    expect(log.filter((entry) => !entry.endsWith('/progress'))).toEqual([
      'POST /problems/two-sum/activity',
      'GET /problems/two-sum/cases',
      'POST /problems/two-sum/submissions',
    ]);
    expect(pulses).toEqual([12]);
  });

  test('Submit goes on after a second and a half when the pulse is not answered', async ({ page }) => {
    const { pulses, log } = await openProblem(page, { pulsesHang: true });
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect.poll(() => pulses).toEqual([12]);
    await page.clock.runFor(1_400);
    expect(log).not.toContain('GET /problems/two-sum/cases');
    await page.clock.runFor(200);
    await expect(page.getByText('Accepted').first()).toBeVisible();
    expect(log).toContain('POST /problems/two-sum/submissions');
    await expect(alerts(page)).toHaveCount(0);
  });

  test('Submit stores its result when the pulse fails', async ({ page }) => {
    const { pulses, log } = await openProblem(page, { pulseFailures: 5 });
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 12);
    await page.getByRole('button', { name: 'Submit' }).click();
    await expect(page.getByText('Accepted').first()).toBeVisible();
    expect(pulses).toEqual([12]);
    expect(log).toContain('POST /problems/two-sum/submissions');
    await expect(alerts(page)).toHaveCount(0);
  });

  test('on a return visit the line keeps the delivered time, takes the reloaded value and goes on counting', async ({ page }) => {
    const { pulses, api } = await openProblem(page, { activeSeconds: 18 * 60 });
    await expect(editor(page)).toBeVisible();
    await takeTheClock(page);
    await work(page, 65);
    await expect.poll(() => pulses).toEqual([30, 30]);
    await expectTime(page, 'Time on this problem · 19 min');

    // The member leaves for the list; the API now holds the two pulses and the final one.
    await page.clock.resume();
    await page.getByRole('link', { name: 'Problems' }).first().click();
    await expect(page).toHaveURL(/\/me\/problems$/);
    await expect.poll(() => pulses.length).toBe(3);
    const listLoads = api.listLoads;

    // Back on the problem, the reload is not answered yet: the line shows the loaded problem with every delivered second.
    let release!: () => void;
    api.hold = new Promise<void>((resolve) => (release = resolve));
    const loadsBefore = api.problemLoads;
    await page.goBack();
    await expect(editor(page)).toBeVisible();
    await expect.poll(() => api.problemLoads).toBe(loadsBefore + 1);
    await expectTime(page, 'Time on this problem · 19 min');

    // A pulse of this visit is delivered while the reload is still out.
    await page.clock.pauseAt(new Date(STARTED.getTime() + 3 * 60 * 60_000));
    await work(page, 65);
    await expect.poll(() => pulses.length).toBe(5);
    await expectTime(page, 'Time on this problem · 20 min');

    // The reload arrives with the API's value, which has those seconds and more from another tab.
    api.activeSeconds = 25 * 60;
    release();
    await expectTime(page, 'Time on this problem · 25 min');

    // Later pulses are added to the reloaded value.
    await work(page, 65);
    await expect.poll(() => pulses.length).toBe(7);
    await expectTime(page, 'Time on this problem · 26 min');
    // The list was not loaded again by any pulse.
    expect(api.listLoads).toBe(listLoads);
  });
});
