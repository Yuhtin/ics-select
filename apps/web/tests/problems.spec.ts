import { expect, test, type Page, type Request } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

const STARTER = 'def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass';

const problem = {
  slug: 'two-sum', title: 'Two Sum', language: 'python',
  statement:
    'Você recebe uma lista de inteiros `nums` e um inteiro `target`.\n\nDevolva os dois índices em ordem crescente.\n\n## Restrições\n\n- `2 <= len(nums) <= 10^4`\n- Existe exatamente um par válido.',
  functionName: 'two_sum',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'target', type: 'int' }],
  returnType: 'list[int]', starterCode: STARTER, comparison: 'EXACT',
  hints: [
    'Para cada número `x`, o par dele só pode ser `target - x`.',
    'Que estrutura responde "já vi este valor?" em `O(1)`?',
    'Guarde `valor -> índice` em um dicionário.',
  ],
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

// A problem that declares constraints: a forbidden operator and a protected argument.
const NO_DIVISION = 'This problem does not allow the / and // operators.';
const NO_MUTATION = "This problem does not allow modifying the argument 'nums'.";
const constrained = {
  ...problem,
  slug: 'two-sum-constrained',
  constraints: {
    forbidden: [{ kind: 'operator', names: ['Div', 'FloorDiv'], message: NO_DIVISION }],
    immutableParams: ['nums'],
  },
};
const DIVIDES = 'def two_sum(nums, target):\n    half = target // 2\n    return solve(nums, target)  # correct';
const SORTS_INPUT = 'def two_sum(nums, target):\n    nums.sort()\n    return solve(nums, target)  # correct';

// What Submit runs: the examples followed by cases the page never shows.
const battery = [
  ...problem.examples,
  { args: [[-1, -2, -3, -4, -5], -8], expected: [2, 4] },
  { args: [[0, 4, 3, 0], 0], expected: [0, 3] },
];

type OmittedReason = 'TOO_LARGE' | 'CHANGED';
type FailedCase = {
  index: number; args: unknown[] | null; expected: unknown; caseOmitted: boolean;
  caseOmittedReason: OmittedReason | null;
  actual: unknown; actualOmitted: boolean; error: string | null;
};
type StoredSubmission = {
  id: string; language: string; code: string; verdict: string; passed: number; total: number;
  failedCase: FailedCase | null; elapsedMs: number; evaluatedBy: string; verified: boolean; createdAt: string;
};

const stored = (o: Partial<StoredSubmission>): StoredSubmission => ({
  id: 's1', language: 'python', code: CORRECT, verdict: 'ACCEPTED', passed: 5, total: 5, failedCase: null,
  elapsedMs: 5, evaluatedBy: 'BROWSER', verified: false, createdAt: new Date().toISOString(), ...o,
});

const summary = ({ id, language, verdict, passed, total, elapsedMs, createdAt }: StoredSubmission) => ({
  id, language, verdict, passed, total, elapsedMs, createdAt,
});

type MockOptions = {
  submissions?: StoredSubmission[];
  /** Every save answers 500. */
  failSave?: boolean;
  /** How many saves answer 400 BATTERY_MISMATCH before one is accepted. */
  batteryMismatches?: number;
  /** Every save answers 429. */
  rateLimited?: boolean;
  /** Every save answers 400: the server does not accept the body. */
  rejectSave?: boolean;
  /** The API reports the failing case without its input and expected output, for this reason. */
  omitCase?: OmittedReason;
  /** The member's stored progress on the problem. The mock updates this object as the API would. */
  progress?: Progress;
  /** How many solution requests answer 500 before one is served. */
  solutionFailures?: number;
  /** Every record of the problem being opened answers 429. */
  progressRateLimited?: boolean;
};

type Progress = { firstOpenedAt: string | null; solutionViewedAt: string | null; firstSolvedAt: string | null };
const noProgress = (): Progress => ({ firstOpenedAt: null, solutionViewedAt: null, firstSolvedAt: null });

// Served only by the solution endpoint. The markup in it must reach the page as text.
const SOLUTION_CODE =
  'def two_sum(nums: list[int], target: int) -> list[int]:\n    seen = {}  # <img src=x data-testid="injected">\n    return [seen[target - n], i]';
const SOLUTION_EXPLANATION =
  'A ideia é consultar um dicionário com os valores já vistos.\n\nTempo `O(n)` e espaço `O(n)`. <b data-testid="injected">x</b>';

// The fingerprint served with the cases on the n-th load of the battery.
const batteryHashOf = (load: number) => String(load % 10).repeat(64);

async function mockProblemPage(page: Page, options: MockOptions = {}) {
  let mismatchesLeft = options.batteryMismatches ?? 0;
  let solutionFailuresLeft = options.solutionFailures ?? 0;
  const progress = options.progress ?? noProgress();
  let batteryLoads = 0;
  // In-memory stand-in for the submissions API, newest first.
  const submissions = [...(options.submissions ?? [])];
  await page.addInitScript(() => {
    localStorage.setItem('ics_access_token', 'problems-token');
    type Execution = {
      actual: unknown; stdout: string; error: string | null; timedOut: boolean; elapsedMs: number; aborted?: boolean;
    };
    const ok = (actual: unknown): Execution => ({ actual, stdout: '', error: null, timedOut: false, elapsedMs: 1 });
    const answers: Record<string, unknown> = {
      '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2], '[[3,3],6]': [0, 1],
      '[[-1,-2,-3,-4,-5],-8]': [2, 4], '[[0,4,3,0],0]': [0, 3],
    };
    const w = window as unknown as {
      __icsCodeRunner: unknown; __runRequests: unknown[]; __executedCases: number; __disposed: number;
    };
    w.__runRequests = [];
    w.__executedCases = 0;
    w.__disposed = 0;
    // Settles a case that is still running when the runner is released.
    let stopPending: (() => void) | null = null;
    const aborted = (error: string): Execution => ({ ...ok(null), error, aborted: true });
    const execute = (code: string, args: unknown[], constraints?: { forbidden?: { message: string }[] }): Execution => {
      // Stands in for the driver's checks: a rule broken in the code fails
      // the case before it runs; a changed argument fails it after.
      if (constraints?.forbidden?.length && code.includes('//')) {
        return { ...ok(null), violation: `${constraints.forbidden[0].message} (line 2)` } as Execution;
      }
      if (constraints && code.includes('nums.sort()') && JSON.stringify(args) !== '[[2,7,11,15],9]') {
        return { ...ok(null), violation: "This problem does not allow modifying the argument 'nums'." } as Execution;
      }
      if (code.includes('# worker crash')) return aborted('The Python worker stopped unexpectedly.');
      if (code.includes('# unreadable')) return aborted('The returned value is too large or too deeply nested to be checked.');
      if (code.includes('# long output')) return ok(Array.from({ length: 500 }, (_, i) => i));
      if (code.includes('while True')) return { ...ok(null), timedOut: true, elapsedMs: 10_000 };
      if (code.includes('raise')) return { ...ok(null), error: 'ValueError: boom (line 2)' };
      if (code.includes('# correct')) return ok(answers[JSON.stringify(args)]);
      if (code.includes('return [0, 1]')) return ok([0, 1]);
      return ok(null);
    };
    // Injected through the CodeRunner seam: the page resolves its runner from here.
    w.__icsCodeRunner = {
      async run(request: {
        code: string;
        problem: { constraints?: { forbidden?: { message: string }[] } };
        cases: { args: unknown[] }[];
        stopWhen?: (execution: Execution, index: number) => boolean;
      }): Promise<Execution[]> {
        const { stopWhen, ...plain } = request;
        w.__runRequests.push(plain);
        const executions: Execution[] = [];
        for (const [index, c] of request.cases.entries()) {
          // A case that never finishes on its own: it ends when the runner is released.
          const execution = request.code.includes('# hangs')
            ? await new Promise<Execution>((resolve) => {
                stopPending = () => resolve(aborted('The run was stopped.'));
              })
            : execute(request.code, c.args, request.problem.constraints);
          // A case refused for a forbidden construct was never executed.
          if (!(execution as { violation?: string }).violation?.includes('(line')) w.__executedCases += 1;
          executions.push(execution);
          if (execution.timedOut || execution.error !== null || stopWhen?.(execution, index)) break;
        }
        return executions;
      },
      dispose() {
        w.__disposed += 1;
        stopPending?.();
        stopPending = null;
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
    if (path === '/problems/two-sum-constrained') return route.fulfill({ json: constrained });
    if (/^\/problems\/[^/]+\/cases$/.test(path) && !path.includes('does-not-exist')) {
      batteryLoads += 1;
      return route.fulfill({ json: { hash: batteryHashOf(batteryLoads), cases: battery } });
    }
    if (/^\/problems\/[^/]+\/progress$/.test(path) && req.method() === 'POST') {
      if (options.progressRateLimited) {
        return route.fulfill({
          status: 429, json: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a moment.' } },
        });
      }
      progress.firstOpenedAt ??= new Date().toISOString();
      return route.fulfill({ status: 201, json: progress });
    }
    if (/^\/problems\/[^/]+\/solution$/.test(path) && req.method() === 'POST') {
      if (solutionFailuresLeft > 0) {
        solutionFailuresLeft -= 1;
        return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } });
      }
      // Like the API: a member with no accepted submission has the first view recorded, once.
      progress.firstOpenedAt ??= new Date().toISOString();
      if (!progress.firstSolvedAt) progress.solutionViewedAt ??= new Date().toISOString();
      return route.fulfill({ json: { code: SOLUTION_CODE, explanation: SOLUTION_EXPLANATION, progress } });
    }
    if (/^\/problems\/[^/]+\/submissions$/.test(path)) {
      if (req.method() === 'GET') return route.fulfill({ json: submissions.map(summary) });
      if (options.failSave) {
        return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } });
      }
      if (options.rejectSave) {
        return route.fulfill({ status: 400, json: { error: { code: 'VALIDATION', message: 'invalid body — code: too long' } } });
      }
      if (options.rateLimited) {
        return route.fulfill({
          status: 429, json: { error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again in a moment.' } },
        });
      }
      if (mismatchesLeft > 0) {
        mismatchesLeft -= 1;
        return route.fulfill({
          status: 400,
          json: {
            error: {
              code: 'BATTERY_MISMATCH',
              message: 'invalid body — batteryHash: the cases of this problem have changed',
              details: { total: 5 },
            },
          },
        });
      }
      // Like the API, the answer joins the reported failing case with its case from the battery.
      const { batteryHash: _sent, ...body } = req.postDataJSON() as Omit<StoredSubmission, 'failedCase'> & {
        failedCase: FailedCase | null; batteryHash: string;
      };
      const shown = options.omitCase
        ? { args: null, expected: null, caseOmitted: true, caseOmittedReason: options.omitCase }
        : { ...battery[body.failedCase?.index ?? 0], caseOmitted: false, caseOmittedReason: null };
      const failedCase = body.failedCase && { ...body.failedCase, ...shown };
      const created = stored({ ...body, failedCase, id: `new-${submissions.length + 1}` });
      submissions.unshift(created);
      // Like the API: the first accepted submission sets the first-solved time.
      if (created.verdict === 'ACCEPTED') progress.firstSolvedAt ??= created.createdAt;
      return route.fulfill({ status: 201, json: created });
    }
    if (/^\/problems\/[^/]+\/submissions\/[^/]+$/.test(path)) {
      const found = submissions.find((s) => s.id === path.split('/').pop());
      if (found) return route.fulfill({ json: found });
      return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'submission not found' } } });
    }
    if (path === '/problems/broken') {
      return route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } });
    }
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

const failedCase = (page: Page) => page.getByTestId('failed-case');
const historyRows = (page: Page) => page.getByTestId('submission-row');
const pathOf = (r: Request) => new URL(r.url()).pathname;
// The bodies of the submissions sent to be stored.
const posted = (requests: Request[]) =>
  requests.filter((r) => r.method() === 'POST' && pathOf(r).endsWith('/submissions')).map((r) => r.postDataJSON());
const solutionRequests = (requests: Request[]) => requests.filter((r) => pathOf(r).endsWith('/solution'));
const solutionToggle = (page: Page) => page.getByRole('button', { name: 'Solution', exact: true });
const solutionCode = (page: Page) => page.getByTestId('solution-code');
const executedCases = (page: Page) =>
  page.evaluate(() => (window as unknown as { __executedCases: number }).__executedCases);

async function runCode(page: Page, code: string) {
  await editor(page).fill(code);
  await page.getByRole('button', { name: 'Run', exact: true }).click();
}

async function submitCode(page: Page, code: string) {
  await editor(page).fill(code);
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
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
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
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
  // Besides the record that the problem was opened, Run sends nothing to be stored.
  expect(requests.filter((r) => r.method() !== 'GET').map(pathOf)).toEqual(['/problems/two-sum/progress']);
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
  // Judging stops at the first failure, and so does execution.
  await expect(results(page).nth(0)).toHaveAttribute('data-status', 'PASSED');
  await expect(results(page).nth(2)).toHaveAttribute('data-status', 'NOT_RUN');
  expect(await page.evaluate(() => (window as unknown as { __executedCases: number }).__executedCases)).toBe(2);
});

test('an infinite loop ends as Time Limit Exceeded and the page stays usable', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum');
  await runCode(page, LOOP);

  await expect(verdict(page)).toHaveText('Time Limit Exceeded');
  await expect(results(page).first()).toHaveAttribute('data-status', 'TIME_LIMIT_EXCEEDED');
  await expect(results(page).first()).toContainText('stopped after 10 seconds');

  await expect(page.getByRole('button', { name: 'Run', exact: true })).toBeEnabled();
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

test('code with a forbidden construct ends as Constraint Violated with the rule message, without running', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum-constrained');
  await runCode(page, DIVIDES);

  await expect(verdict(page)).toHaveText('Constraint Violated');
  await expect(page.getByText('0/3 cases passed')).toBeVisible();
  await expect(results(page).nth(0)).toHaveAttribute('data-status', 'CONSTRAINT_VIOLATED');
  await expect(page.getByTestId('case-violation')).toHaveText(`${NO_DIVISION} (line 2)`);
  await expect(results(page).nth(1)).toHaveAttribute('data-status', 'NOT_RUN');
  await expect(results(page).nth(2)).toHaveAttribute('data-status', 'NOT_RUN');
  expect(await page.evaluate(() => (window as unknown as { __executedCases: number }).__executedCases)).toBe(0);

  // The runner received the problem's constraints along with the signature.
  const sent = await page.evaluate(
    () => (window as unknown as { __runRequests: { problem: unknown }[] }).__runRequests[0].problem,
  );
  expect(sent).toEqual({ functionName: 'two_sum', params: problem.params, constraints: constrained.constraints });

  // The same code is fine where the problem declares no rule.
  await page.goto('/me/problems/two-sum');
  await runCode(page, DIVIDES);
  await expect(verdict(page)).toHaveText('Accepted');
});

test('a function that modifies a protected argument ends as Constraint Violated on that case', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/two-sum-constrained');
  await runCode(page, SORTS_INPUT);

  await expect(verdict(page)).toHaveText('Constraint Violated');
  await expect(page.getByText('1/3 cases passed')).toBeVisible();
  await expect(results(page).nth(0)).toHaveAttribute('data-status', 'PASSED');
  const failing = results(page).nth(1);
  await expect(failing).toHaveAttribute('data-status', 'CONSTRAINT_VIOLATED');
  await expect(failing.getByTestId('case-violation')).toHaveText(NO_MUTATION);
  await expect(failing).toContainText('nums = [3, 2, 4], target = 6');
  await expect(results(page).nth(2)).toHaveAttribute('data-status', 'NOT_RUN');

  await runCode(page, CORRECT);
  await expect(verdict(page)).toHaveText('Accepted');
});

test('an unknown slug shows not found', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/does-not-exist');
  await expect(page.getByRole('alert').filter({ hasText: 'Problem not found.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);
});

test('a failed load is not reported as not found and can be retried', async ({ page }) => {
  await mockProblemPage(page);
  await page.goto('/me/problems/broken');
  const alert = page.getByRole('alert').filter({ hasText: 'Could not load this problem.' });
  await expect(alert).toBeVisible();
  await expect(page.getByText('Problem not found.')).toHaveCount(0);

  await page.route(`${API_BASE}/problems/broken`, (route) => route.fulfill({ json: { ...problem, slug: 'broken' } }));
  await alert.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
});

test.describe('Submit', () => {
  test('a correct solution runs the full battery, is stored as accepted and appears in the history', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await expect(page.getByText('No submissions yet.')).toBeVisible();
    await submitCode(page, CORRECT);

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByText('5/5 cases passed')).toBeVisible();
    await expect(failedCase(page)).toHaveCount(0);

    // The runner got every case of the battery, examples and hidden ones alike.
    const sent = await page.evaluate(() => (window as unknown as { __runRequests: { cases: unknown[] }[] }).__runRequests);
    expect(sent).toHaveLength(1);
    expect(sent[0].cases).toEqual(battery.map((c) => ({ args: c.args })));
    expect(await executedCases(page)).toBe(5);

    expect(posted(requests)).toEqual([
      {
        language: 'python', code: CORRECT, verdict: 'ACCEPTED', passed: 5, total: 5, batteryHash: batteryHashOf(1),
        failedCase: null, elapsedMs: 5,
      },
    ]);

    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page).first()).toHaveAttribute('data-verdict', 'ACCEPTED');
    await expect(historyRows(page).first()).toContainText('Accepted');
    await expect(historyRows(page).first()).toContainText('5/5');
    await expect(historyRows(page).first()).toContainText('just now');
    await expect(historyRows(page).first()).toHaveAttribute('aria-current', 'true');
  });

  test('a wrong solution stops at the first failing case, is stored and shows its detail', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, WRONG);

    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(page.getByText('1/5 cases passed')).toBeVisible();
    await expect(failedCase(page)).toContainText('Case 2');
    await expect(failedCase(page)).toContainText('nums = [3, 2, 4], target = 6');
    await expect(failedCase(page).getByText('Expected')).toBeVisible();
    await expect(failedCase(page)).toContainText('[1, 2]');
    await expect(failedCase(page).getByText('Output')).toBeVisible();
    await expect(failedCase(page)).toContainText('[0, 1]');
    // Nothing ran past the failing case.
    expect(await executedCases(page)).toBe(2);

    expect(posted(requests)).toEqual([
      {
        language: 'python', code: WRONG, verdict: 'WRONG_ANSWER', passed: 1, total: 5, elapsedMs: 2,
        batteryHash: batteryHashOf(1),
        failedCase: { index: 1, actual: [0, 1], actualOmitted: false, error: null },
      },
    ]);
    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page).first()).toHaveAttribute('data-verdict', 'WRONG_ANSWER');
    await expect(historyRows(page).first()).toContainText('1/5');
  });

  test('an exception is stored as Runtime Error with the interpreter message', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, RAISES);

    await expect(verdict(page)).toHaveText('Runtime Error');
    await expect(page.getByText('0/5 cases passed')).toBeVisible();
    await expect(page.getByTestId('case-error')).toHaveText('ValueError: boom (line 2)');
    expect(posted(requests)[0]).toMatchObject({
      verdict: 'RUNTIME_ERROR', passed: 0, total: 5,
      failedCase: { index: 0, actual: null, actualOmitted: false, error: 'ValueError: boom (line 2)' },
    });
  });

  test('an infinite loop is stored as Time Limit Exceeded and the page stays usable', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, LOOP);

    await expect(verdict(page)).toHaveText('Time Limit Exceeded');
    await expect(failedCase(page)).toContainText('stopped after 10 seconds');
    expect(posted(requests)[0]).toMatchObject({
      verdict: 'TIME_LIMIT_EXCEEDED', passed: 0, elapsedMs: 10_000,
      failedCase: { index: 0, actual: null, actualOmitted: false, error: null },
    });

    await submitCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    // Newest first.
    await expect(historyRows(page)).toHaveCount(2);
    await expect(historyRows(page).nth(0)).toHaveAttribute('data-verdict', 'ACCEPTED');
    await expect(historyRows(page).nth(1)).toHaveAttribute('data-verdict', 'TIME_LIMIT_EXCEEDED');
  });

  test('the history lists past submissions newest first and reopens the code of an old one', async ({ page }) => {
    await mockProblemPage(page, {
      submissions: [
        stored({ id: 's2', createdAt: new Date(Date.now() - 2 * 3_600_000).toISOString() }),
        stored({
          id: 's1', code: WRONG, verdict: 'WRONG_ANSWER', passed: 1, elapsedMs: 2,
          createdAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
          failedCase: { index: 1, ...battery[1], caseOmitted: false, actual: [0, 1], actualOmitted: false, error: null },
        }),
      ],
    });
    await page.goto('/me/problems/two-sum');

    await expect(historyRows(page)).toHaveCount(2);
    await expect(historyRows(page).nth(0)).toContainText('Accepted');
    await expect(historyRows(page).nth(0)).toContainText('2h ago');
    await expect(historyRows(page).nth(1)).toContainText('Wrong Answer');
    await expect(historyRows(page).nth(1)).toContainText('3d ago');
    await expect(editor(page)).toContainText('# Write your solution here');

    await historyRows(page).nth(1).click();
    await expect(editor(page)).toContainText('return [0, 1]');
    await expect(editor(page)).not.toContainText('# Write your solution here');
    await expect(historyRows(page).nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Showing a past submission.')).toBeVisible();
    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(failedCase(page)).toContainText('nums = [3, 2, 4], target = 6');

    // The reopened code is what the next Run executes.
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(results(page).nth(1)).toHaveAttribute('data-status', 'WRONG_ANSWER');
    const sent = await page.evaluate(() => (window as unknown as { __runRequests: { code: string }[] }).__runRequests);
    expect(sent[0].code).toBe(WRONG);

    await historyRows(page).nth(0).click();
    await expect(editor(page)).toContainText('# correct');
    await expect(verdict(page)).toHaveText('Accepted');
  });

  test('a stored constraint violation is listed and opened with its rule message', async ({ page }) => {
    await mockProblemPage(page, {
      submissions: [
        stored({
          id: 's3', code: WRONG, verdict: 'CONSTRAINT_VIOLATED', passed: 1, elapsedMs: 2,
          failedCase: {
            index: 1, ...battery[1], caseOmitted: false, actual: null, actualOmitted: false, error: NO_DIVISION,
          },
        }),
      ],
    });
    await page.goto('/me/problems/two-sum');
    await expect(historyRows(page).first()).toContainText('Constraint Violated');
    await historyRows(page).first().click();
    await expect(verdict(page)).toHaveText('Constraint Violated');
    await expect(page.getByTestId('case-violation')).toHaveText(NO_DIVISION);
  });

  test('the verdict is still shown when the submission cannot be saved', async ({ page }) => {
    await mockProblemPage(page, { failSave: true });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, WRONG);

    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(failedCase(page)).toContainText('nums = [3, 2, 4], target = 6');
    await expect(page.getByRole('alert').filter({ hasText: 'could not be saved' })).toContainText('Submit again');
    await expect(historyRows(page)).toHaveCount(0);
  });

  test('a battery that cannot be loaded is reported and nothing is stored', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.route(`${API_BASE}/problems/two-sum/cases`, (route) =>
      route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'Internal server error' } } }),
    );
    await page.goto('/me/problems/two-sum');
    await submitCode(page, CORRECT);

    await expect(page.getByRole('alert').filter({ hasText: 'Internal server error' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeEnabled();
    expect(await executedCases(page)).toBe(0);
    expect(posted(requests)).toHaveLength(0);
  });

  test('Submit sends the problem constraints to the runner, and a violation is shown and stored', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum-constrained');
    await submitCode(page, DIVIDES);

    await expect(verdict(page)).toHaveText('Constraint Violated');
    await expect(page.getByText('0/5 cases passed')).toBeVisible();
    await expect(page.getByTestId('case-violation')).toHaveText(`${NO_DIVISION} (line 2)`);
    // The refused case was never executed.
    expect(await executedCases(page)).toBe(0);

    const sent = await page.evaluate(
      () => (window as unknown as { __runRequests: { problem: unknown; cases: unknown[] }[] }).__runRequests,
    );
    expect(sent).toHaveLength(1);
    expect(sent[0].problem).toEqual({ functionName: 'two_sum', params: problem.params, constraints: constrained.constraints });
    expect(sent[0].cases).toHaveLength(battery.length);

    expect(posted(requests)).toEqual([
      {
        language: 'python', code: DIVIDES, verdict: 'CONSTRAINT_VIOLATED', passed: 0, total: 5, elapsedMs: 1,
        batteryHash: batteryHashOf(1),
        failedCase: { index: 0, actual: null, actualOmitted: false, error: `${NO_DIVISION} (line 2)` },
      },
    ]);
    await expect(historyRows(page)).toHaveCount(1);
    await expect(historyRows(page).first()).toHaveAttribute('data-verdict', 'CONSTRAINT_VIOLATED');
  });

  test('a protected argument changed on a hidden case is a violation on Submit', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum-constrained');
    await submitCode(page, SORTS_INPUT);

    await expect(verdict(page)).toHaveText('Constraint Violated');
    await expect(page.getByTestId('case-violation')).toHaveText(NO_MUTATION);
    expect(posted(requests)[0]).toMatchObject({
      verdict: 'CONSTRAINT_VIOLATED', passed: 1, failedCase: { index: 1, error: NO_MUTATION },
    });
  });

  test('leaving the page in the middle of a Submit stores nothing', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, 'def two_sum(nums, target):\n    pass  # hangs');
    await expect(page.getByRole('button', { name: 'Submitting…' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __runRequests: unknown[] }).__runRequests.length))
      .toBe(1);

    // Client-side navigation: the page is left, the app keeps running.
    await page.getByRole('link', { name: 'Cohort' }).first().click();
    await expect(page).toHaveURL(/\/me\/cohort$/);
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __disposed: number }).__disposed))
      .toBeGreaterThan(0);
    await page.waitForTimeout(500);
    expect(posted(requests)).toHaveLength(0);
  });

  test('a run the runner could not finish is reported and stores nothing', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');

    await submitCode(page, 'def two_sum(nums, target):\n    pass  # worker crash');
    await expect(page.getByRole('alert').filter({ hasText: 'The Python worker stopped unexpectedly.' })).toBeVisible();
    await expect(verdict(page)).toHaveCount(0);

    await submitCode(page, 'def two_sum(nums, target):\n    pass  # unreadable');
    await expect(page.getByRole('alert').filter({ hasText: 'too large or too deeply nested' })).toBeVisible();
    await expect(verdict(page)).toHaveCount(0);

    expect(posted(requests)).toHaveLength(0);
    await expect(historyRows(page)).toHaveCount(0);

    // The same holds for Run, and the page stays usable.
    await runCode(page, 'def two_sum(nums, target):\n    pass  # worker crash');
    await expect(page.getByRole('alert').filter({ hasText: 'The Python worker stopped unexpectedly.' })).toBeVisible();
    await submitCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    expect(posted(requests)).toHaveLength(1);
  });

  test('a long output is shown truncated', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, 'def two_sum(nums, target):\n    return list(range(500))  # long output');

    await expect(verdict(page)).toHaveText('Wrong Answer');
    const output = failedCase(page).locator('dd').last();
    await expect(output).toContainText('[0, 1, 2, 3');
    await expect(output).toContainText('… (truncated)');
    expect((await output.innerText()).length).toBeLessThan(450);

    // Run truncates the same way.
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(results(page).first()).toContainText('… (truncated)');
  });

  test('a failing case too large to display is said so instead of shown', async ({ page }) => {
    await mockProblemPage(page, { omitCase: 'TOO_LARGE' });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, WRONG);

    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(failedCase(page)).toContainText('Case 2');
    await expect(failedCase(page)).toContainText('too large to display');
    await expect(failedCase(page).getByText('Input', { exact: true })).toHaveCount(0);
    await expect(failedCase(page).getByText('Expected', { exact: true })).toHaveCount(0);
    await expect(failedCase(page)).toContainText('[0, 1]');
  });

  test('a past submission whose test case has changed says so instead of showing the case', async ({ page }) => {
    const old = stored({
      id: 'old', code: WRONG, verdict: 'WRONG_ANSWER', passed: 1,
      failedCase: {
        index: 1, args: null, expected: null, caseOmitted: true, caseOmittedReason: 'CHANGED',
        actual: [0, 1], actualOmitted: false, error: null,
      },
    });
    await mockProblemPage(page, { submissions: [old] });
    await page.goto('/me/problems/two-sum');
    await historyRows(page).first().click();

    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(page.getByTestId('case-omitted')).toContainText('has changed since this submission');
    await expect(failedCase(page)).not.toContainText('too large to display');
    await expect(failedCase(page).getByText('Input', { exact: true })).toHaveCount(0);
    await expect(failedCase(page).getByText('Expected', { exact: true })).toHaveCount(0);
    await expect(failedCase(page)).toContainText('[0, 1]');
  });

  test('empty code is not run or submitted, and the reason is shown', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, '   \n\n');

    await expect(page.getByTestId('submit-blocked')).toContainText('Write your solution before submitting.');
    expect(await executedCases(page)).toBe(0);
    expect(posted(requests)).toHaveLength(0);
    expect(requests.filter((r) => new URL(r.url()).pathname.endsWith('/cases'))).toHaveLength(0);

    // The next action clears the message.
    await submitCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByTestId('submit-blocked')).toHaveCount(0);
  });

  test('code longer than a submission can hold is not run or submitted', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await submitCode(page, `${CORRECT}\n# ${'x'.repeat(50_000)}`);

    await expect(page.getByTestId('submit-blocked')).toContainText('longer than the 50,000 characters');
    expect(await executedCases(page)).toBe(0);
    expect(posted(requests)).toHaveLength(0);

    // Run does not store anything, so it is not held back.
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(results(page)).toHaveCount(3);
    await expect(page.getByTestId('submit-blocked')).toHaveCount(0);
  });

  test('a save the server does not accept is not presented as worth submitting again', async ({ page }) => {
    await mockProblemPage(page, { rejectSave: true });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, CORRECT);

    await expect(verdict(page)).toHaveText('Accepted');
    const alert = page.getByRole('alert').filter({ hasText: 'could not be saved' });
    await expect(alert).toContainText('the server did not accept it');
    await expect(alert).not.toContainText('Submit again to record it');
    await expect(historyRows(page)).toHaveCount(0);
  });

  test('when the battery changed, the cases are loaded again and the code runs once more', async ({ page }) => {
    const requests = await mockProblemPage(page, { batteryMismatches: 1 });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, CORRECT);

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(historyRows(page)).toHaveCount(1);
    // Each attempt carries the fingerprint served with the cases it ran.
    expect(posted(requests).map((b) => b.batteryHash)).toEqual([batteryHashOf(1), batteryHashOf(2)]);
    expect(requests.filter((r) => new URL(r.url()).pathname.endsWith('/cases'))).toHaveLength(2);
    expect(await executedCases(page)).toBe(10);
  });

  test('a battery that keeps differing is retried once only', async ({ page }) => {
    const requests = await mockProblemPage(page, { batteryMismatches: 99 });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, CORRECT);

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByRole('alert').filter({ hasText: 'was not saved' })).toContainText('test cases of this problem changed');
    await page.waitForTimeout(300);
    expect(posted(requests)).toHaveLength(2);
    await expect(historyRows(page)).toHaveCount(0);
  });

  test('a rate-limited save shows the verdict and says the result was not saved', async ({ page }) => {
    await mockProblemPage(page, { rateLimited: true });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, CORRECT);

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByRole('alert').filter({ hasText: 'Too many requests.' })).toContainText('was not saved');
    await expect(historyRows(page)).toHaveCount(0);
  });

  test('opening a past submission asks before replacing code that was not submitted', async ({ page }) => {
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await editor(page).fill('def two_sum(nums, target):\n    return "draft"');

    await historyRows(page).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Replace the code in the editor?');
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor(page)).toContainText('"draft"');
    await expect(verdict(page)).toHaveCount(0);

    await historyRows(page).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Replace code' }).click();
    await expect(editor(page)).toContainText('# correct');
    await expect(verdict(page)).toHaveText('Accepted');

    // Code that is in the history is replaced without asking.
    await historyRows(page).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('code that was just submitted is replaced without asking', async ({ page }) => {
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await submitCode(page, WRONG);
    await expect(historyRows(page)).toHaveCount(2);

    await historyRows(page).nth(1).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(editor(page)).toContainText('# correct');
  });
});

test.describe('Solution', () => {
  test('loading the problem records the open once and requests no solution', async ({ page }) => {
    const progress = noProgress();
    const requests = await mockProblemPage(page, { progress });
    await page.goto('/me/problems/two-sum');

    await expect(solutionToggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(solutionCode(page)).toHaveCount(0);
    await expect(page.getByText('consultar um dicionário')).toHaveCount(0);
    await expect(page.getByText('No submissions yet.')).toBeVisible();
    expect(requests.filter((r) => pathOf(r).endsWith('/progress'))).toHaveLength(1);
    expect(solutionRequests(requests)).toHaveLength(0);
    expect(progress.firstOpenedAt).not.toBeNull();
    expect(progress.solutionViewedAt).toBeNull();
    // The problem itself is served without its solution.
    expect(JSON.stringify(problem)).not.toContain('seen = {}');
  });

  test('a member who has not solved the problem confirms first, and the view is recorded once', async ({ page }) => {
    const progress = noProgress();
    const requests = await mockProblemPage(page, { progress });
    await page.goto('/me/problems/two-sum');

    await solutionToggle(page).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Show the solution before solving?');
    await expect(dialog).toContainText('is recorded');
    await expect(dialog).toContainText('may be visible to the program admin');
    expect(solutionRequests(requests)).toHaveLength(0);

    await dialog.getByRole('button', { name: 'Show solution' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(solutionCode(page)).toContainText('def two_sum(nums: list[int], target: int) -> list[int]:');
    await expect(page.getByTestId('solution-explanation')).toContainText('consultar um dicionário');
    await expect(solutionToggle(page)).toHaveAttribute('aria-expanded', 'true');
    const viewedAt = progress.solutionViewedAt;
    expect(viewedAt).not.toBeNull();

    // Collapsing and opening again asks nothing and requests nothing.
    await solutionToggle(page).click();
    await expect(solutionCode(page)).toHaveCount(0);
    await solutionToggle(page).click();
    await expect(solutionCode(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(1);

    // On a later visit the view is already recorded: the section opens directly.
    await page.reload();
    await solutionToggle(page).click();
    await expect(solutionCode(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(2);
    expect(progress.solutionViewedAt).toBe(viewedAt);
  });

  test('cancelling the confirmation requests nothing, records nothing and shows nothing', async ({ page }) => {
    const progress = noProgress();
    const requests = await mockProblemPage(page, { progress });
    await page.goto('/me/problems/two-sum');

    await solutionToggle(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Keep trying' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(solutionToggle(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(solutionCode(page)).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(0);
    expect(progress.solutionViewedAt).toBeNull();

    // Asking again shows the confirmation again.
    await solutionToggle(page).click();
    await expect(page.getByRole('dialog')).toContainText('Show the solution before solving?');
  });

  test('a member who already solved the problem opens the solution directly, with no view recorded', async ({ page }) => {
    const progress = { ...noProgress(), firstOpenedAt: '2026-12-01T10:00:00.000Z', firstSolvedAt: '2026-12-01T10:30:00.000Z' };
    const requests = await mockProblemPage(page, { progress, submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('solved-status')).toHaveText('Solved');

    await solutionToggle(page).click();
    await expect(solutionCode(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(1);
    expect(progress.solutionViewedAt).toBeNull();
    await expect(page.getByTestId('solved-status')).toHaveText('Solved');
  });

  test('solving on this visit lets the solution open directly afterwards', async ({ page }) => {
    const progress = noProgress();
    await mockProblemPage(page, { progress });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('solved-status')).toHaveCount(0);

    await submitCode(page, WRONG);
    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(page.getByTestId('solved-status')).toHaveCount(0);

    await submitCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByTestId('solved-status')).toHaveText('Solved');

    await solutionToggle(page).click();
    await expect(solutionCode(page)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(progress.solutionViewedAt).toBeNull();
  });

  test('solving after viewing the solution is labelled as such', async ({ page }) => {
    const progress = noProgress();
    await mockProblemPage(page, { progress });
    await page.goto('/me/problems/two-sum');

    await solutionToggle(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show solution' }).click();
    await expect(solutionCode(page)).toBeVisible();
    // The editor takes input again once the dialog has left the page.
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await submitCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByTestId('solved-status')).toHaveText('Solved after viewing the solution');
    expect(progress.solutionViewedAt).not.toBeNull();
    expect(progress.firstSolvedAt).not.toBeNull();
  });

  test('the solution and its explanation are shown as text', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await solutionToggle(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show solution' }).click();

    await expect(solutionCode(page)).toHaveText(SOLUTION_CODE);
    await expect(page.getByTestId('solution-explanation')).toContainText('<b data-testid="injected">x</b>');
    await expect(page.getByTestId('solution-explanation').locator('code')).toHaveText(['O(n)', 'O(n)']);
    await expect(page.getByTestId('injected')).toHaveCount(0);
  });

  test('a view recorded at the instant of the first accepted submission, or later, is labelled Solved', async ({ page }) => {
    const instant = '2026-12-01T10:30:00.000Z';
    const progress = { firstOpenedAt: '2026-12-01T10:00:00.000Z', solutionViewedAt: instant, firstSolvedAt: instant };
    await mockProblemPage(page, { progress, submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('solved-status')).toHaveText('Solved');
  });

  test('the section cannot be opened while a Submit is running', async ({ page }) => {
    const requests = await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await expect(solutionToggle(page)).toBeEnabled();
    await submitCode(page, 'def two_sum(nums, target):\n    pass  # hangs');
    await expect(page.getByRole('button', { name: 'Submitting…' })).toBeVisible();

    await expect(solutionToggle(page)).toBeDisabled();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(0);
  });

  test('a rate-limited record of the open is sent once and the page stays usable', async ({ page }) => {
    const requests = await mockProblemPage(page, { progressRateLimited: true });
    await page.goto('/me/problems/two-sum');
    await runCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');

    // Coming back to the window asks for nothing again.
    await page.evaluate(() => {
      window.dispatchEvent(new Event('focus'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(1500);
    expect(requests.filter((r) => pathOf(r).endsWith('/progress'))).toHaveLength(1);

    // With the progress unknown, the section asks before requesting the solution.
    await solutionToggle(page).click();
    await expect(page.getByRole('dialog')).toContainText('Show the solution before solving?');
    expect(solutionRequests(requests)).toHaveLength(0);
  });

  test('a solution that cannot be loaded is reported and can be retried without asking again', async ({ page }) => {
    const requests = await mockProblemPage(page, { solutionFailures: 1 });
    await page.goto('/me/problems/two-sum');
    await solutionToggle(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Show solution' }).click();

    const alert = page.getByRole('alert').filter({ hasText: 'Could not load the solution.' });
    await expect(alert).toBeVisible();
    await expect(solutionCode(page)).toHaveCount(0);

    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(solutionCode(page)).toBeVisible();
    await expect(alert).toHaveCount(0);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(solutionRequests(requests)).toHaveLength(2);
  });
});

test.describe('Editor comfort', () => {
  const DRAFT = 'def two_sum(nums, target):\n    return "my draft"';
  const draftStatus = (page: Page) => page.getByTestId('draft-status');
  const resetButton = (page: Page) => page.getByRole('button', { name: 'Reset', exact: true });
  const draftEntries = (page: Page) =>
    page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ics:problem-draft:')));
  /** Signs the page in as another member from its next load on. */
  const signInAs = (page: Page, id: string) =>
    page.route(`${API_BASE}/me`, (route) => route.fulfill({ json: { ...member, id } }));

  test('the code survives a reload right after typing, and closing the tab', async ({ page, context }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(draftStatus(page)).toHaveText('');

    await editor(page).fill(DRAFT);
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
    await expect(editor(page)).not.toContainText('# Write your solution here');
    await expect(draftStatus(page)).toHaveText('Draft saved');

    // The restored draft is what Run executes.
    await page.getByRole('button', { name: 'Run', exact: true }).click();
    await expect(results(page)).toHaveCount(3);
    const sent = await page.evaluate(() => (window as unknown as { __runRequests: { code: string }[] }).__runRequests);
    expect(sent[0].code).toBe(DRAFT);

    await page.close();
    const later = await context.newPage();
    await mockProblemPage(later);
    await later.goto('/me/problems/two-sum');
    await expect(editor(later)).toContainText('"my draft"');
  });

  test('the draft is saved a moment after typing stops, one entry per problem', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await editor(page).fill(`${DRAFT}  # more`);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('ics:problem-draft:v1:me-1:two-sum:python')))
      .toContain('# more');
    expect(await draftEntries(page)).toEqual(['ics:problem-draft:v1:me-1:two-sum:python']);

    // Another problem keeps its own code.
    await page.goto('/me/problems/two-sum-constrained');
    await expect(editor(page)).toContainText('# Write your solution here');
  });

  test('Reset restores the starter code after confirming, and it stays after a reload', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(resetButton(page)).toBeDisabled();

    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await resetButton(page).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Reset to the starter code?');
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(editor(page)).toContainText('"my draft"');

    await resetButton(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset code' }).click();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(editor(page)).not.toContainText('"my draft"');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    await expect(draftStatus(page)).toHaveText('');
    await expect(resetButton(page)).toBeDisabled();
    expect(await draftEntries(page)).toEqual([]);

    await page.reload();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(editor(page)).not.toContainText('"my draft"');
  });

  test('another member on the same browser does not see the draft', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');

    await signInAs(page, 'me-2');
    await page.reload();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(editor(page)).not.toContainText('"my draft"');
    await expect(draftStatus(page)).toHaveText('');
    await editor(page).fill('def two_sum(nums, target):\n    return "theirs"');
    await expect(draftStatus(page)).toHaveText('Draft saved');

    // Each member finds their own code again.
    await signInAs(page, 'me-1');
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
    await expect(editor(page)).not.toContainText('"theirs"');
  });

  test('a reopened submission becomes the draft', async ({ page }) => {
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await historyRows(page).first().click();
    await expect(editor(page)).toContainText('# correct');
    await expect(draftStatus(page)).toHaveText('Draft saved');

    await page.reload();
    await expect(editor(page)).toContainText('# correct');
    await expect(editor(page)).not.toContainText('# Write your solution here');
  });

  test('Reset after opening a past submission leaves no submission shown as open', async ({ page }) => {
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    await page.goto('/me/problems/two-sum');
    await historyRows(page).first().click();
    await expect(historyRows(page).first()).toHaveAttribute('aria-current', 'true');
    await expect(page.getByText('Showing a past submission.')).toBeVisible();

    await resetButton(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset code' }).click();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(page.getByText('Showing a past submission.')).toHaveCount(0);
    await expect(verdict(page)).toHaveCount(0);
    await expect(page.locator('[data-testid="submission-row"][aria-current="true"]')).toHaveCount(0);
    await expect(historyRows(page)).toHaveCount(1);
  });

  test('the draft status is a status region, and code that is too long is said so', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    await expect(draftStatus(page)).toHaveAttribute('role', 'status');
    await expect(draftStatus(page)).toHaveText('');

    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await editor(page).fill(`${DRAFT}\n# ${'x'.repeat(50_000)}`);
    await expect(draftStatus(page)).toHaveText('Draft not saved: code is too long');

    // The last code that fitted is what comes back.
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
    await expect(draftStatus(page)).toHaveText('Draft saved');
  });

  test('a draft written against an earlier starter code says so until dismissed', async ({ page }) => {
    await mockProblemPage(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('planted')) return;
      sessionStorage.setItem('planted', '1');
      localStorage.setItem(
        'ics:problem-draft:v1:me-1:two-sum:python',
        JSON.stringify({ code: 'def two_sum(nums, target):\n    return "old draft"', at: 1, starter: 'earlier' }),
      );
    });
    const note = page.getByTestId('stale-starter');
    await page.goto('/me/problems/two-sum');
    await expect(editor(page)).toContainText('"old draft"');
    await expect(note).toHaveText('The starter code for this problem has changed since this draft. Reset to see the new one.');

    // Editing the draft does not make the note go away.
    await editor(page).fill(DRAFT);
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
    await expect(note).toBeVisible();

    await note.getByRole('button', { name: 'Dismiss' }).click();
    await expect(note).toHaveCount(0);
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
    await expect(note).toHaveCount(0);
  });

  test('Reset removes the note about the starter code', async ({ page }) => {
    await mockProblemPage(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('planted')) return;
      sessionStorage.setItem('planted', '1');
      localStorage.setItem(
        'ics:problem-draft:v1:me-1:two-sum:python',
        JSON.stringify({ code: 'def two_sum(nums, target):\n    return "old draft"', at: 1, starter: 'earlier' }),
      );
    });
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('stale-starter')).toBeVisible();
    await resetButton(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset code' }).click();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(page.getByTestId('stale-starter')).toHaveCount(0);
  });

  const plantDraft = (page: Page) =>
    page.addInitScript(() => {
      if (sessionStorage.getItem('planted')) return;
      sessionStorage.setItem('planted', '1');
      localStorage.setItem(
        'ics:problem-draft:v1:me-1:two-sum:python',
        JSON.stringify({ code: 'def two_sum(nums, target):\n    return "kept"', at: 1 }),
      );
    });
  const pending = (page: Page) => page.getByTestId('editor-pending');
  const NO_ACCOUNT = 'Could not load your account.';

  test('at 1280px the statement, hints and history do not wait for the member; the editor does, and opens with their draft', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    await plantDraft(page);
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(`${API_BASE}/me`, async (route) => {
      await held;
      await route.fulfill({ json: member });
    });
    await page.goto('/me/problems/two-sum');

    await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
    await expect(page.getByTestId('problem-example')).toHaveCount(3);
    await page.getByRole('button', { name: 'Show a hint' }).click();
    await expect(page.getByTestId('problem-hint')).toHaveCount(1);
    await expect(historyRows(page)).toHaveCount(1);
    // Opening a submission needs the editor.
    await expect(historyRows(page).first()).toBeDisabled();
    await expect(pending(page).getByRole('status')).toHaveText('Loading…');
    await expect(page.getByTestId('code-editor')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Run', exact: true })).toHaveCount(0);

    release();
    await expect(editor(page)).toContainText('"kept"');
    await expect(pending(page)).toHaveCount(0);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await expect(historyRows(page).first()).toBeEnabled();
    // The hint shown before is still shown: nothing was built again.
    await expect(page.getByTestId('problem-hint')).toHaveCount(1);
  });

  test('at 1280px a member that could not be loaded is reported where the editor goes, and can be retried', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
    let failing = true;
    await page.route(`${API_BASE}/me`, (route) =>
      failing
        ? route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } })
        : route.fulfill({ json: member }),
    );
    await page.goto('/me/problems/two-sum');
    await expect(pending(page).getByRole('alert')).toContainText(NO_ACCOUNT);
    await expect(page.getByText(NO_ACCOUNT)).toHaveCount(1);
    await expect(page.getByTestId('code-editor')).toHaveCount(0);
    await expect(page.getByTestId('problem-example')).toHaveCount(3);
    await expect(page.getByRole('button', { name: 'Show a hint' })).toBeVisible();
    await expect(historyRows(page)).toHaveCount(1);

    failing = false;
    await pending(page).getByRole('button', { name: 'Try again' }).click();
    await expect(editor(page)).toContainText('# Write your solution here');
    await expect(pending(page)).toHaveCount(0);
    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');
  });

  for (const outcome of ['delayed', 'failing'] as const) {
    test(`at 600px nothing waits for the member: /me ${outcome}`, async ({ page }) => {
      await page.setViewportSize({ width: 600, height: 900 });
      await mockProblemPage(page, { submissions: [stored({ id: 's1' })] });
      await plantDraft(page);
      await page.route(`${API_BASE}/me`, (route) =>
        outcome === 'failing'
          ? route.fulfill({ status: 500, json: { error: { code: 'INTERNAL', message: 'boom' } } })
          // Never answered while the test runs.
          : new Promise<void>(() => {}),
      );
      await page.goto('/me/problems/two-sum');

      await expect(page.getByRole('heading', { level: 1, name: 'Two Sum' })).toBeVisible();
      await expect(page.getByTestId('problem-example')).toHaveCount(3);
      await expect(page.getByTestId('computer-required')).toBeVisible();
      await page.getByRole('button', { name: 'Show a hint' }).click();
      await expect(page.getByTestId('problem-hint')).toHaveCount(1);
      // A past submission is read as on any narrow screen.
      await historyRows(page).first().click();
      await expect(page.getByTestId('submission-code')).toContainText('# correct');
      await expect(pending(page)).toHaveCount(0);
      await expect(page.getByText(NO_ACCOUNT)).toHaveCount(0);
      await expect(page.getByText('Loading…')).toHaveCount(0);
      // The draft is left as it was.
      expect(await page.evaluate(() => localStorage.getItem('ics:problem-draft:v1:me-1:two-sum:python'))).toContain('"at":1');
    });
  }

  test('signing out does not report the account as not loaded while the page is being left', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await mockProblemPage(page);
    // Told by the page whenever the note is in the document, however briefly.
    let reported = 0;
    await page.exposeFunction('__noAccountShown', () => {
      reported += 1;
    });
    await page.addInitScript((text) => {
      const check = () => {
        if (document.body?.textContent?.includes(text)) void (window as unknown as { __noAccountShown: () => void }).__noAccountShown();
      };
      new MutationObserver(check).observe(document, { childList: true, subtree: true, characterData: true });
    }, NO_ACCOUNT);
    // The sign-in page takes a moment, so the problem page stays on screen after the session ends.
    await page.route('**/login', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 800));
      await route.continue();
    });
    await page.goto('/me/problems/two-sum');
    await editor(page).fill(DRAFT);
    await expect(draftStatus(page)).toHaveText('Draft saved');

    // Clicked through the DOM: the development overlay of the framework sits over that corner.
    await page.getByRole('button', { name: 'Sign out' }).dispatchEvent('click');
    await page.waitForURL('**/login');
    expect(reported).toBe(0);
    expect(await draftEntries(page)).toEqual([]);
  });

  test('selecting everything and typing over it, then cutting and pasting the starter code back', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    const lines = () => editor(page).locator('.cm-line').allTextContents();
    const storedCode = () =>
      page.evaluate(() => {
        const raw = localStorage.getItem('ics:problem-draft:v1:me-1:two-sum:python');
        return raw === null ? null : (JSON.parse(raw).code as string);
      });
    await expect(editor(page)).toContainText('# Write your solution here');

    // Real key events: the whole starter code is selected and typed over.
    await editor(page).click();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('x = 1');
    // The starter code is gone. Typing over a selection that ends in a line
    // with text may leave one empty line after what was typed.
    await expect.poll(async () => (await lines()).join('\n')).toMatch(/^x = 1\n?$/);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await expect(resetButton(page)).toBeEnabled();
    // What is stored is what the editor holds.
    await expect.poll(storedCode).toBe((await lines()).join('\n'));

    await resetButton(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset code' }).click();
    await expect.poll(lines).toEqual(STARTER.split('\n'));
    await expect(editor(page)).toBeFocused();

    // Cutting everything leaves an empty document, which is a draft.
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.press('ControlOrMeta+x');
    await expect.poll(lines).toEqual(['']);
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await expect(resetButton(page)).toBeEnabled();
    await expect.poll(storedCode).toBe('');

    // Pasting it back makes the starter code again: no draft, nothing to reset.
    await page.keyboard.press('ControlOrMeta+v');
    await expect.poll(lines).toEqual(STARTER.split('\n'));
    await expect(draftStatus(page)).toHaveText('');
    await expect(resetButton(page)).toBeDisabled();
    await expect.poll(storedCode).toBeNull();
  });

  test('the editor keeps working when the browser refuses to store the draft', async ({ page }) => {
    await mockProblemPage(page);
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
    });
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/me/problems/two-sum');
    await runCode(page, CORRECT);
    await expect(results(page)).toHaveCount(3);
    await expect(draftStatus(page)).toHaveText('Draft not saved: this browser could not store it');
    expect(errors).toEqual([]);
  });

  test('something else stored under the draft key is ignored', async ({ page }) => {
    await mockProblemPage(page);
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('planted')) {
        sessionStorage.setItem('planted', '1');
        localStorage.setItem('ics:problem-draft:v1:me-1:two-sum:python', '{"code": 42');
      }
    });
    await page.goto('/me/problems/two-sum');
    await expect(editor(page)).toContainText('# Write your solution here');
    await editor(page).fill(DRAFT);
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
  });

  test('a screen without the editor shows no draft controls and leaves the draft storage alone', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await mockProblemPage(page);
    // An entry the editor would remove on reading it, and one it would restore.
    await page.addInitScript(() => {
      localStorage.setItem('ics:problem-draft:v1:me-1:two-sum:python', '{"code": 42');
      localStorage.setItem(
        'ics:problem-draft:v1:me-1:two-sum-constrained:python',
        JSON.stringify({ code: 'def two_sum(nums, target):\n    return "kept"', at: 1, starter: 'earlier' }),
      );
    });
    const entries = () =>
      page.evaluate(() =>
        Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('ics:problem-draft:'))),
      );
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect(page.getByTestId('problem-example')).toHaveCount(3);
    await expect(page.getByTestId('code-editor')).toHaveCount(0);
    await expect(draftStatus(page)).toHaveCount(0);
    await expect(resetButton(page)).toHaveCount(0);
    await expect(page.getByTestId('stale-starter')).toHaveCount(0);
    const before = await entries();
    expect(before['ics:problem-draft:v1:me-1:two-sum:python']).toBe('{"code": 42');

    // The hints are part of what is read there.
    await page.getByRole('button', { name: 'Show a hint' }).click();
    await expect(page.getByTestId('problem-hint')).toHaveCount(1);

    await page.goto('/me/problems/two-sum-constrained');
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect(page.getByTestId('stale-starter')).toHaveCount(0);
    expect(await entries()).toEqual(before);
  });

  test('the draft is read when the editor first appears, and stays the same across the breakpoint', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await mockProblemPage(page);
    await page.addInitScript(() => {
      if (sessionStorage.getItem('planted')) return;
      sessionStorage.setItem('planted', '1');
      localStorage.setItem(
        'ics:problem-draft:v1:me-1:two-sum:python',
        JSON.stringify({ code: 'def two_sum(nums, target):\n    return "kept"', at: 1 }),
      );
    });
    const storedCode = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('ics:problem-draft:v1:me-1:two-sum:python') ?? '{}').code);
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('computer-required')).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(editor(page)).toContainText('"kept"');
    await expect(draftStatus(page)).toHaveText('Draft saved');
    await expect(resetButton(page)).toBeEnabled();

    // Typed code is stored as the editor goes away, and is there when it comes back.
    await editor(page).fill(DRAFT);
    await page.setViewportSize({ width: 600, height: 900 });
    await expect(page.getByTestId('computer-required')).toBeVisible();
    expect(await storedCode()).toBe(DRAFT);

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(editor(page)).toContainText('"my draft"');
    await expect(draftStatus(page)).toHaveText('Draft saved');
    expect(await storedCode()).toBe(DRAFT);
    await page.reload();
    await expect(editor(page)).toContainText('"my draft"');
  });

  test('hints are revealed in order, one per click', async ({ page }) => {
    await mockProblemPage(page);
    await page.goto('/me/problems/two-sum');
    const hints = page.getByTestId('problem-hint');
    const progress = page.getByTestId('hints-progress');
    await expect(hints).toHaveCount(0);
    await expect(progress).toHaveText('0 of 3 shown');
    await expect(page.getByText('o par dele só pode ser')).toHaveCount(0);

    await page.getByRole('button', { name: 'Show a hint' }).click();
    await expect(hints).toHaveCount(1);
    await expect(hints.nth(0)).toContainText('Hint 1');
    await expect(hints.nth(0)).toContainText('o par dele só pode ser target - x.');
    await expect(progress).toHaveText('1 of 3 shown');

    await page.getByRole('button', { name: 'Show next hint' }).click();
    await expect(hints).toHaveCount(2);
    await expect(hints.nth(1)).toContainText('Que estrutura responde');
    await expect(page.getByText('em um dicionário')).toHaveCount(0);

    await page.getByRole('button', { name: 'Show next hint' }).click();
    await expect(hints).toHaveCount(3);
    await expect(hints.nth(2)).toContainText('Guarde valor -> índice em um dicionário.');
    await expect(progress).toHaveText('3 of 3 shown');
    await expect(page.getByRole('button', { name: /hint/i })).toHaveCount(0);
  });

  test('a problem without hints shows no hints section', async ({ page }) => {
    await mockProblemPage(page);
    await page.route(`${API_BASE}/problems/two-sum`, (route) => route.fulfill({ json: { ...problem, hints: [] } }));
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('problem-example')).toHaveCount(3);
    await expect(page.getByRole('region', { name: 'Hints' })).toHaveCount(0);
  });
});
