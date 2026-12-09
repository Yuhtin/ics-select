import { expect, test, type Page, type Request } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

const STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass\n';

const problem = {
  slug: 'two-sum', title: 'Two Sum', language: 'python',
  statement:
    'Você recebe uma lista de inteiros `nums` e um inteiro `target`.\n\nDevolva os dois índices em ordem crescente.\n\n## Restrições\n\n- `2 <= len(nums) <= 10^4`\n- Existe exatamente um par válido.',
  functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: STARTER, comparison: 'EXACT',
  difficulty: 'EASY', sourceUrl: 'https://leetcode.com/problems/two-sum/',
  examples: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
    { args: [[3, 3], 6], expected: [0, 1] },
  ],
};

// Code the fake runner recognises. It never executes anything: it maps a
// marker in the submitted code to canned per-case executions.
const CORRECT = 'def two_sum(nums, target):\n    return solve(nums, target)  # correct';
const WRONG = 'def two_sum(nums, target):\n    return [0, 1]';
const LOOP = 'def two_sum(nums, target):\n    while True:\n        pass';
const RAISES = 'def two_sum(nums, target):\n    raise ValueError("boom")';

async function mockProblemPage(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('ics_access_token', 'problems-token');
    type Execution = { actual: unknown; stdout: string; error: string | null; timedOut: boolean; elapsedMs: number };
    const ok = (actual: unknown): Execution => ({ actual, stdout: '', error: null, timedOut: false, elapsedMs: 1 });
    const answers: Record<string, unknown> = { '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2], '[[3,3],6]': [0, 1] };
    const w = window as unknown as { __icsCodeRunner: unknown; __runRequests: unknown[] };
    w.__runRequests = [];
    // Injected through the CodeRunner seam: the page resolves its runner from here.
    w.__icsCodeRunner = {
      async run(request: { code: string; cases: { args: unknown[] }[] }): Promise<Execution[]> {
        w.__runRequests.push(request);
        if (request.code.includes('while True')) return [{ ...ok(null), timedOut: true, elapsedMs: 10_000 }];
        if (request.code.includes('raise')) return [{ ...ok(null), error: 'ValueError: boom (line 2)' }];
        if (request.code.includes('# correct')) return request.cases.map((c) => ok(answers[JSON.stringify(c.args)]));
        if (request.code.includes('return [0, 1]')) return request.cases.map(() => ok([0, 1]));
        return request.cases.map(() => ok(null));
      },
    };
  });
  const requests: Request[] = [];
  await page.route(`${API_BASE}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push(req);
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/problems/two-sum') return route.fulfill({ json: problem });
    if (path.startsWith('/problems/')) {
      return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'problem not found' } } });
    }
    return route.fulfill({ json: {} });
  });
  return requests;
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Code editor' });
const results = (page: Page) => page.getByTestId('case-result');
const verdict = (page: Page) => page.getByTestId('verdict');

async function runCode(page: Page, code: string) {
  await editor(page).fill(code);
  await page.getByRole('button', { name: 'Run' }).click();
}

test('shows the statement, the examples and the editor with the starter code', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
  await expect(page.getByText('Você recebe uma lista de inteiros')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Restrições' })).toBeVisible();
  await expect(page.getByRole('link', { name: /Original problem/ })).toHaveAttribute('href', problem.sourceUrl);

  const examples = page.getByTestId('problem-example');
  await expect(examples).toHaveCount(3);
  await expect(examples.first()).toContainText('nums = [2, 7, 11, 15], target = 9');
  await expect(examples.first()).toContainText('[0, 1]');

  await expect(editor(page)).toContainText('def two_sum(nums: list[int], target: int) -> list[int]:');
  await expect(editor(page)).toContainText('# Write your solution here');
  await expect(page.getByRole('button', { name: 'Run' })).toBeEnabled();
  await expect(results(page)).toHaveCount(0);
});

test('a correct solution passes every example and Run stores nothing', async ({ page }) => {
  const requests = await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await runCode(page, CORRECT);

  await expect(verdict(page)).toHaveText('Accepted');
  await expect(page.getByText('3/3 cases passed')).toBeVisible();
  await expect(results(page)).toHaveCount(3);
  for (const row of await results(page).all()) await expect(row).toHaveAttribute('data-status', 'PASSED');

  // The runner got the code as typed, the declared function and the example args only.
  const sent = await page.evaluate(() => (window as unknown as { __runRequests: unknown[] }).__runRequests);
  expect(sent).toEqual([
    {
      code: CORRECT,
      language: 'python',
      problem: { functionName: 'two_sum', params: problem.params },
      cases: problem.examples.map((e) => ({ args: e.args })),
    },
  ]);
  expect(requests.filter((r) => r.method() !== 'GET')).toHaveLength(0);
});

test('a wrong solution shows input, expected and output of the failing case', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await runCode(page, WRONG);

  await expect(verdict(page)).toHaveText('Wrong Answer');
  await expect(page.getByText('1/3 cases passed')).toBeVisible();
  const failing = results(page).nth(1);
  await expect(failing).toHaveAttribute('data-status', 'WRONG_ANSWER');
  await expect(failing).toContainText('nums = [3, 2, 4], target = 6');
  await expect(failing.getByText('Expected')).toBeVisible();
  await expect(failing).toContainText('[1, 2]');
  await expect(failing.getByText('Output')).toBeVisible();
  await expect(failing).toContainText('[0, 1]');
  // Judging stops at the first failure.
  await expect(results(page).nth(0)).toHaveAttribute('data-status', 'PASSED');
  await expect(results(page).nth(2)).toHaveAttribute('data-status', 'NOT_RUN');
});

test('an infinite loop ends as Time Limit Exceeded and the page stays usable', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await runCode(page, LOOP);

  await expect(verdict(page)).toHaveText('Time Limit Exceeded');
  await expect(results(page).first()).toHaveAttribute('data-status', 'TIME_LIMIT_EXCEEDED');
  await expect(results(page).first()).toContainText('stopped after 10 seconds');

  await expect(page.getByRole('button', { name: 'Run' })).toBeEnabled();
  await runCode(page, CORRECT);
  await expect(verdict(page)).toHaveText('Accepted');
});

test('an exception ends as Runtime Error with the interpreter message', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await runCode(page, RAISES);

  await expect(verdict(page)).toHaveText('Runtime Error');
  await expect(page.getByTestId('case-error')).toHaveText('ValueError: boom (line 2)');
  await expect(results(page).nth(1)).toHaveAttribute('data-status', 'NOT_RUN');
});

test('an unknown slug shows not found', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/does-not-exist');
  await expect(page.getByRole('alert').filter({ hasText: 'Problem not found.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run' })).toHaveCount(0);
});
