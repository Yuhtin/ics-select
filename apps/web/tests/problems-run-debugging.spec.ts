import { expect, test, type Page, type Request } from '@playwright/test';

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
  comparison: 'EXACT', hints: [], difficulty: 'EASY', sourceUrl: 'https://leetcode.com/problems/two-sum/',
  examples: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
    { args: [[3, 3], 6], expected: [0, 1] },
  ],
};
const battery = [...problem.examples, { args: [[0, 4, 3, 0], 0], expected: [0, 3] }];

// The member's own case used across these tests, as typed and as shown.
const CUSTOM_NUMS = '[1, 5, 8]';
const CUSTOM_TARGET = '13';
const CUSTOM_SHOWN = 'nums = [1, 5, 8], target = 13';
const CUSTOM_KEY = 'ics:problem-custom-case:v1:me-1:two-sum:python';

// Code the fake runner recognises. It executes nothing: a marker in the code
// selects what every case reports.
const CORRECT = 'def two_sum(nums, target):\n    return solve(nums, target)  # correct';
const PRINTS = `${CORRECT}  # prints`;
const WARNS = `${CORRECT}  # prints  # stderr`;
const LONG_OUTPUT = `${CORRECT}  # long output`;
const MARKUP = `${CORRECT}  # markup`;
const RAISES =
  'def helper(xs):\n    print("before the error")\n    return xs[5]  # raises\n\ndef two_sum(nums, target):\n    total = 0\n    return helper(nums)';
const BROKEN = 'def two_sum(nums, target)\n    return []  # syntax';
const RAISES_ON_CUSTOM = `${CORRECT}  # custom raises`;
const LOOPS_ON_CUSTOM = `${CORRECT}  # custom loops`;
const UNREADABLE_ON_CUSTOM = `${CORRECT}  # custom unreadable`;
const OUTPUT_UNAVAILABLE = `${CORRECT}  # output unavailable`;
const UNREADABLE = 'Your function returned a value that could not be read.';

const OUTPUT_LIMIT = 20_000;

type FakeOptions = {
  /** Steps of a run that wait until the test calls `release`. */
  gates?: ('load' | 'run')[];
  /** How many runs find that the interpreter cannot be loaded before one loads it. */
  failedLoads?: number;
};

async function mockProblemPage(page: Page, options: FakeOptions = {}) {
  await page.addInitScript(({ gates, failedLoads, limit, unreadable }) => {
    // Not the member's first session: the token is set once, so signing out stays signed out.
    localStorage.setItem('ics_access_token', 'problems-token');
    type Execution = {
      actual: unknown; stdout: string; error: string | null; timedOut: boolean; elapsedMs: number;
      stderr?: string; stdoutTruncated?: boolean; stderrTruncated?: boolean; outputUnavailable?: boolean;
      errorLine?: number; errorTrace?: { line: number; name: string }[];
    };
    type RunRequest = {
      code: string;
      cases: { args: unknown[] }[];
      stopWhen?: (execution: Execution, index: number) => boolean;
      onPhase?: (phase: 'loading' | 'running') => void;
    };
    const answers: Record<string, unknown> = {
      '[[2,7,11,15],9]': [0, 1], '[[3,2,4],6]': [1, 2], '[[3,3],6]': [0, 1], '[[0,4,3,0],0]': [0, 3],
      '[[1,5,8],13]': [1, 2],
    };
    const w = window as unknown as {
      __icsCodeRunner: unknown;
      __runRequests: unknown[];
      __phases: string[];
      __release: (gate: string) => void;
    };
    w.__runRequests = [];
    w.__phases = [];
    const waiting = new Map<string, () => void>();
    w.__release = (gate) => {
      waiting.get(gate)?.();
      waiting.delete(gate);
    };
    const gate = (name: 'load' | 'run') =>
      gates.includes(name) ? new Promise<void>((resolve) => waiting.set(name, resolve)) : Promise.resolve();

    const ok = (actual: unknown): Execution => ({ actual, stdout: '', error: null, timedOut: false, elapsedMs: 1 });
    const execute = (code: string, args: unknown[]): Execution => {
      const key = JSON.stringify(args);
      const isCustom = key === '[[1,5,8],13]';
      if (code.includes('# syntax')) {
        return { ...ok(null), error: "SyntaxError: expected ':' (line 1)", errorLine: 1 };
      }
      if (code.includes('# raises')) {
        return {
          ...ok(null),
          stdout: 'before the error\n',
          error: 'IndexError: list index out of range (line 3)',
          errorLine: 3,
          errorTrace: [{ line: 7, name: 'two_sum' }, { line: 3, name: 'helper' }],
        };
      }
      if (isCustom && code.includes('# custom raises')) {
        return { ...ok(null), stdout: 'reached\n', error: 'KeyError: 13 (line 2)', errorLine: 2, errorTrace: [{ line: 2, name: 'two_sum' }] };
      }
      if (isCustom && code.includes('# custom loops')) {
        return { ...ok(null), stdout: 'entering the loop\n', timedOut: true, elapsedMs: 10_000 };
      }
      // A case that ends without a result of the code: the run of that case is rejected.
      if (isCustom && code.includes('# custom unreadable')) throw new Error(unreadable);
      const execution = ok(code.includes('# correct') ? (answers[key] ?? null) : null);
      if (code.includes('# prints')) execution.stdout = `checking ${key}\n  -> done\n`;
      if (code.includes('# stderr')) execution.stderr = `warning: slow path for ${key}\n`;
      if (code.includes('# long output')) {
        execution.stdout = 'x'.repeat(limit);
        execution.stdoutTruncated = true;
        execution.stderr = 'e'.repeat(limit);
        execution.stderrTruncated = true;
      }
      if (code.includes('# output unavailable')) execution.outputUnavailable = true;
      if (code.includes('# markup')) {
        execution.stdout = '<img src=x data-testid="injected" onerror="window.__injected = true"><b>bold</b>\n';
        execution.stderr = '<script>window.__injected = true</script>\n';
      }
      return execution;
    };

    let loaded = false;
    let loadsToFail = failedLoads;
    // Injected through the CodeRunner seam: the page resolves its runner from here.
    w.__icsCodeRunner = {
      async run(request: RunRequest): Promise<Execution[]> {
        const { stopWhen, onPhase, ...plain } = request;
        w.__runRequests.push({ ...plain, stops: stopWhen !== undefined });
        const report = (phase: 'loading' | 'running') => {
          w.__phases.push(phase);
          onPhase?.(phase);
        };
        // Like the real runner: only a run that has to wait for the interpreter reports the wait.
        if (!loaded) {
          report('loading');
          await gate('load');
          if (loadsToFail > 0) {
            loadsToFail -= 1;
            const error = new Error('The Python environment could not be loaded. Loading took too long.');
            error.name = 'RunnerUnavailableError';
            throw error;
          }
          loaded = true;
        }
        report('running');
        await gate('run');
        const executions: Execution[] = [];
        for (const [index, c] of request.cases.entries()) {
          const execution = execute(request.code, c.args);
          executions.push(execution);
          if (execution.timedOut || execution.error !== null || stopWhen?.(execution, index)) break;
        }
        return executions;
      },
    };
  }, { gates: options.gates ?? [], failedLoads: options.failedLoads ?? 0, limit: OUTPUT_LIMIT, unreadable: UNREADABLE });

  const requests: Request[] = [];
  await page.route(`${API_BASE}/**`, (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    requests.push(req);
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/problems/two-sum') return route.fulfill({ json: problem });
    if (path === '/problems/two-sum/cases') return route.fulfill({ json: { hash: 'a'.repeat(64), cases: battery } });
    if (path === '/problems/two-sum/submissions') {
      if (req.method() === 'GET') return route.fulfill({ json: [] });
      const { batteryHash: _sent, ...body } = req.postDataJSON() as Record<string, unknown>;
      return route.fulfill({
        status: 201,
        json: { ...body, id: 'new-1', evaluatedBy: 'BROWSER', verified: false, createdAt: new Date().toISOString() },
      });
    }
    if (path === '/problems/two-sum/progress') {
      return route.fulfill({ status: 201, json: { firstOpenedAt: new Date().toISOString(), solutionViewedAt: null, firstSolvedAt: null } });
    }
    return route.fulfill({ json: {} });
  });
  return requests;
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Code editor' });
const runButton = (page: Page) => page.getByRole('button', { name: 'Run', exact: true });
const results = (page: Page) => page.getByTestId('case-result');
const verdict = (page: Page) => page.getByTestId('verdict');
const customCase = (page: Page) => page.getByTestId('custom-case');
const customFields = (page: Page) => page.getByTestId('custom-case-field');
const customErrors = (page: Page) => page.getByTestId('custom-case-error');
const customResult = (page: Page) => page.getByTestId('custom-case-result');
const sentRuns = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __runRequests: { cases: { args: unknown[] }[]; stops: boolean }[] }).__runRequests,
  );
const phases = (page: Page) => page.evaluate(() => (window as unknown as { __phases: string[] }).__phases);
const release = (page: Page, gate: 'load' | 'run') =>
  page.evaluate((name) => (window as unknown as { __release: (gate: string) => void }).__release(name), gate);

async function openProblem(page: Page, options: FakeOptions = {}) {
  const requests = await mockProblemPage(page, options);
  await page.goto('/me/problems/two-sum');
  await expect(editor(page)).toBeVisible();
  return requests;
}

async function runCode(page: Page, code: string) {
  await editor(page).fill(code);
  await runButton(page).click();
}

async function addCustomCase(page: Page, nums = CUSTOM_NUMS, target = CUSTOM_TARGET) {
  await page.getByRole('button', { name: 'Add custom case' }).click();
  await customFields(page).nth(0).fill(nums);
  await customFields(page).nth(1).fill(target);
}

test.describe('custom case', () => {
  test('is offered beside the editor, with one field per parameter named after it', async ({ page }) => {
    await openProblem(page);
    await expect(customFields(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Add custom case' }).click();

    await expect(customFields(page)).toHaveCount(2);
    // Adding the case puts the member in its first field.
    await expect(page.getByRole('textbox', { name: 'nums list[int]' })).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'target int' })).toBeVisible();
    // An example of the problem shows the format.
    await expect(customFields(page).nth(0)).toHaveAttribute('placeholder', '[2,7,11,15]');
    await expect(customFields(page).nth(1)).toHaveAttribute('placeholder', '9');
    await expect(customCase(page)).toContainText('One JSON value per parameter.');
  });

  test('a valid case runs after the examples and shows what it returned, with no pass or fail mark', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, CORRECT);

    // The examples are judged as before; the custom case does not count among them.
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByText('3/3 cases passed')).toBeVisible();
    await expect(results(page)).toHaveCount(3);

    await expect(customResult(page)).toHaveAttribute('data-status', 'RETURNED');
    await expect(customResult(page)).toContainText(CUSTOM_SHOWN);
    await expect(customResult(page).getByText('Returned')).toBeVisible();
    await expect(customResult(page)).toContainText('[1, 2]');
    await expect(customResult(page).getByText('Expected')).toHaveCount(0);
    await expect(customResult(page).getByText(/Passed|Wrong Answer|Accepted/)).toHaveCount(0);

    // The runner got the examples first, then the custom case alone, which is never stopped by a judgement.
    expect(await sentRuns(page)).toMatchObject([
      { cases: problem.examples.map((e) => ({ args: e.args })), stops: true },
      { cases: [{ args: [[1, 5, 8], 13] }], stops: false },
    ]);
  });

  test('it runs even when an example fails, and Submit never uses it', async ({ page }) => {
    const requests = await openProblem(page);
    await addCustomCase(page);
    // No marker: every example returns nothing, so the first one is a wrong answer.
    await runCode(page, 'def two_sum(nums, target):\n    return None');
    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(customResult(page)).toContainText('None');
    expect(await sentRuns(page)).toHaveLength(2);

    await editor(page).fill(CORRECT);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByTestId('submission-result')).toBeVisible();
    await expect(customResult(page)).toHaveCount(0);
    const runs = await sentRuns(page);
    // One more run, of the full battery only.
    expect(runs).toHaveLength(3);
    expect(runs[2].cases).toEqual(battery.map((c) => ({ args: c.args })));
    const stored = requests.find((r) => r.method() === 'POST' && r.url().endsWith('/submissions'))?.postDataJSON();
    expect(stored).toMatchObject({ verdict: 'ACCEPTED', passed: 4, total: 4 });
  });

  test('an invalid case shows what is wrong beside its fields and nothing runs', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page, '[1, 5', '');
    await runCode(page, CORRECT);

    await expect(customErrors(page)).toHaveCount(2);
    await expect(customErrors(page).nth(0)).toHaveText(
      'Not valid JSON. Write lists as [1, 2], text as "abc", and true, false or null.',
    );
    await expect(customErrors(page).nth(1)).toHaveText('Enter a value.');
    await expect(customFields(page).nth(0)).toHaveAttribute('aria-invalid', 'true');
    // The first field to fix has the focus.
    await expect(customFields(page).nth(0)).toBeFocused();
    await expect(results(page)).toHaveCount(0);
    await expect(customResult(page)).toHaveCount(0);
    expect(await sentRuns(page)).toHaveLength(0);
    await expect(runButton(page)).toBeEnabled();
    await expect(page.getByTestId('run-blocked')).toContainText('Nothing was run');

    // Editing a field clears its message; the other one stays until it is fixed.
    await customFields(page).nth(0).fill(CUSTOM_NUMS);
    await expect(customErrors(page)).toHaveCount(1);
    await customFields(page).nth(1).fill(CUSTOM_TARGET);
    await expect(customErrors(page)).toHaveCount(0);
    await runButton(page).click();
    await expect(customResult(page)).toContainText('[1, 2]');
  });

  test.describe('values that are not JSON, or not usable as arguments', () => {
    for (const [label, text, message] of [
      ['a Python literal', 'True', 'Not valid JSON.'],
      ['single quotes', "['a']", 'Not valid JSON.'],
      ['an integer past the safe range', '9007199254740993', 'Integers must be between'],
      ['a number past the float range', '[1e999]', 'This number is too large.'],
    ] as const) {
      test(`${label} is refused before running`, async ({ page }) => {
        await openProblem(page);
        await addCustomCase(page, CUSTOM_NUMS, text);
        await runButton(page).click();
        await expect(customErrors(page)).toHaveCount(1);
        await expect(customErrors(page)).toContainText(message);
        await expect(customFields(page).nth(1)).toBeFocused();
        expect(await sentRuns(page)).toHaveLength(0);
      });
    }
  });

  test('a removed case does not run, and comes back as it was typed', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await customCase(page).getByRole('button', { name: 'Remove' }).click();
    await expect(customFields(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add custom case' })).toBeFocused();

    await runCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(customResult(page)).toHaveCount(0);
    expect(await sentRuns(page)).toHaveLength(1);

    await page.getByRole('button', { name: 'Add custom case' }).click();
    await expect(customFields(page).nth(0)).toHaveValue(CUSTOM_NUMS);
    await expect(customFields(page).nth(1)).toHaveValue(CUSTOM_TARGET);
  });

  test('is kept across runs and across a reload, for this member, problem and language', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, CORRECT);
    await expect(customResult(page)).toBeVisible();
    await expect(customFields(page).nth(0)).toHaveValue(CUSTOM_NUMS);

    const stored = await page.evaluate((key) => localStorage.getItem(key), CUSTOM_KEY);
    expect(JSON.parse(stored ?? 'null')).toMatchObject({ enabled: true, inputs: [CUSTOM_NUMS, CUSTOM_TARGET] });

    await page.reload();
    await expect(customFields(page).nth(0)).toHaveValue(CUSTOM_NUMS);
    await expect(customFields(page).nth(1)).toHaveValue(CUSTOM_TARGET);
    // What ran is not kept: only what was typed.
    await expect(customResult(page)).toHaveCount(0);
  });

  test('a case that raises shows its error and output, without a returned value, and leaves the examples judged', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, RAISES_ON_CUSTOM);

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(customResult(page)).toHaveAttribute('data-status', 'RUNTIME_ERROR');
    await expect(customResult(page).getByTestId('case-error')).toHaveText('KeyError: 13 (line 2)');
    await expect(customResult(page).getByTestId('case-stdout')).toContainText('reached');
    await expect(customResult(page).getByText('Returned')).toHaveCount(0);
    await expect(customResult(page)).toContainText(CUSTOM_SHOWN);
  });

  test('a case that never finishes reports the time limit as an example does, with what it printed', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, LOOPS_ON_CUSTOM);
    await expect(customResult(page)).toHaveAttribute('data-status', 'TIME_LIMIT_EXCEEDED');
    await expect(customResult(page)).toContainText('Execution was stopped after 10 seconds.');
    await expect(customResult(page).getByTestId('case-stdout').locator('pre')).toHaveText('entering the loop\n');
    await expect(customResult(page).getByTestId('partial-output-note')).toHaveText(
      'Output printed just before the limit may not be shown.',
    );
    // The examples keep their results.
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(results(page)).toHaveCount(3);
    await expect(runButton(page)).toBeEnabled();
  });

  test('a case whose run has no result says so in its own row and leaves the examples judged', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, UNREADABLE_ON_CUSTOM);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(results(page)).toHaveCount(3);
    for (const row of await results(page).all()) await expect(row).toHaveAttribute('data-status', 'PASSED');
    await expect(customResult(page)).toHaveAttribute('data-status', 'NOT_COMPLETED');
    await expect(customResult(page)).toContainText(CUSTOM_SHOWN);
    await expect(customResult(page).getByTestId('custom-case-failure')).toHaveText(UNREADABLE);
    await expect(page.getByTestId('run-error')).toHaveCount(0);
    await expect(runButton(page)).toBeEnabled();
  });

  test('a case in use with every field empty is not in use: Run runs the examples and nothing is stored', async ({ page }) => {
    await openProblem(page);
    await page.getByRole('button', { name: 'Add custom case' }).click();
    await runCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(results(page)).toHaveCount(3);
    await expect(customResult(page)).toHaveCount(0);
    await expect(customErrors(page)).toHaveCount(0);
    await expect(page.getByTestId('run-blocked')).toHaveCount(0);
    expect((await sentRuns(page)).map((r) => r.cases.length)).toEqual([3]);
    expect(await page.evaluate((key) => localStorage.getItem(key), CUSTOM_KEY)).toBeNull();

    // Only spaces is nothing typed too.
    await customFields(page).nth(0).fill('  ');
    await runButton(page).click();
    await expect(verdict(page)).toHaveText('Accepted');
    expect(await sentRuns(page)).toHaveLength(2);
    expect(await page.evaluate((key) => localStorage.getItem(key), CUSTOM_KEY)).toBeNull();
  });

  test('a Run that validation stops clears the results of the earlier run', async ({ page }) => {
    await openProblem(page);
    await runCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');

    await addCustomCase(page, '[1, 5', CUSTOM_TARGET);
    await runButton(page).click();
    await expect(page.getByTestId('run-blocked')).toBeVisible();
    await expect(verdict(page)).toHaveCount(0);
    await expect(results(page)).toHaveCount(0);
    expect(await sentRuns(page)).toHaveLength(1);

    // The next run that starts takes the message away.
    await customFields(page).nth(0).fill(CUSTOM_NUMS);
    await runButton(page).click();
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByTestId('run-blocked')).toHaveCount(0);
  });

  test('a float past the safe integers is accepted when written with an exponent; an object with a repeated key is not', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page, '[1e21, 2.5]', '1e21');
    await runCode(page, CORRECT);
    await expect(customResult(page)).toBeVisible();
    expect((await sentRuns(page)).at(-1)?.cases).toEqual([{ args: [[1e21, 2.5], 1e21] }]);

    await customFields(page).nth(0).fill('{"a": 1, "a": 2}');
    await runButton(page).click();
    await expect(customErrors(page)).toHaveText('An object has the same key more than once.');
  });

  test('the fields share one length limit', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page, '[1, 5, 8]', '13');
    await expect(customFields(page).nth(0)).toHaveAttribute('maxlength', String(10_000 - 2));
    await expect(customFields(page).nth(1)).toHaveAttribute('maxlength', String(10_000 - 9));
  });

  test('says so when the case cannot be kept in this browser', async ({ page }) => {
    await openProblem(page);
    await page.getByRole('button', { name: 'Add custom case' }).click();
    await expect(page.getByTestId('custom-case-status')).toHaveText('');
    await page.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await customFields(page).nth(0).fill(CUSTOM_NUMS);
    await expect(page.getByTestId('custom-case-status')).toHaveText('Custom case not saved: this browser could not store it');
    // It still runs.
    await customFields(page).nth(1).fill(CUSTOM_TARGET);
    await runCode(page, CORRECT);
    await expect(customResult(page)).toContainText('[1, 2]');
  });

  test('is not offered on a screen without the editor, and nothing is read from the storage there', async ({ page }) => {
    await page.setViewportSize({ width: 600, height: 900 });
    await mockProblemPage(page);
    await page.addInitScript((key) => {
      localStorage.setItem(key, JSON.stringify({ enabled: true, inputs: ['[1]', '2'], at: 1 }));
    }, CUSTOM_KEY);
    await page.goto('/me/problems/two-sum');
    await expect(page.getByTestId('computer-required')).toBeVisible();
    await expect(customCase(page)).toHaveCount(0);
  });
});

test.describe('output of a case', () => {
  test('what the code printed is shown under each case that ran, apart from the returned value', async ({ page }) => {
    await openProblem(page);
    await addCustomCase(page);
    await runCode(page, PRINTS);

    await expect(page.getByTestId('case-stdout')).toHaveCount(4);
    await expect(results(page).nth(0).getByTestId('case-stdout')).toContainText('checking [[2,7,11,15],9]');
    await expect(results(page).nth(1).getByTestId('case-stdout')).toContainText('checking [[3,2,4],6]');
    await expect(customResult(page).getByTestId('case-stdout')).toContainText('checking [[1,5,8],13]');
    // Line breaks and indentation are kept as printed.
    expect(await results(page).nth(0).getByLabel('Stdout').evaluate((node) => node.textContent)).toBe(
      'checking [[2,7,11,15],9]\n  -> done\n',
    );
    // A case that printed nothing to the error stream has no block for it.
    await expect(page.getByTestId('case-stderr')).toHaveCount(0);
  });

  test('the error stream is shown apart from the standard output', async ({ page }) => {
    await openProblem(page);
    await runCode(page, WARNS);
    await expect(results(page).nth(2).getByTestId('case-stdout')).toContainText('checking [[3,3],6]');
    await expect(results(page).nth(2).getByTestId('case-stderr')).toHaveText(/warning: slow path for \[\[3,3\],6\]/);
  });

  test('a case that printed nothing shows no output block', async ({ page }) => {
    await openProblem(page);
    await runCode(page, CORRECT);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByTestId('case-stdout')).toHaveCount(0);
    await expect(page.getByTestId('case-stderr')).toHaveCount(0);
  });

  test('long output is cut and says so', async ({ page }) => {
    await openProblem(page);
    await runCode(page, LONG_OUTPUT);
    const first = results(page).first();
    await expect(first.getByTestId('output-truncated')).toHaveCount(2);
    await expect(first.getByTestId('case-stdout').getByTestId('output-truncated')).toHaveText(
      'Truncated: only the first 20,000 characters were kept.',
    );
    expect(await first.getByLabel('Stdout').evaluate((node) => node.textContent?.length)).toBe(OUTPUT_LIMIT);
    // The block scrolls inside the case instead of stretching the page.
    const box = await first.getByLabel('Stdout').boundingBox();
    expect(box?.height).toBeLessThanOrEqual(240);
  });

  test('output that could not be read back says so and keeps the result of the case', async ({ page }) => {
    await openProblem(page);
    await runCode(page, OUTPUT_UNAVAILABLE);
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(results(page).first().getByTestId('output-unavailable')).toHaveText('The output of this case could not be read.');
    await expect(results(page).first().getByTestId('case-stdout')).toHaveCount(0);
  });

  test('output is shown as text: markup in it is not interpreted', async ({ page }) => {
    await openProblem(page);
    await runCode(page, MARKUP);
    const first = results(page).first();
    await expect(first.getByLabel('Stdout')).toHaveText('<img src=x data-testid="injected" onerror="window.__injected = true"><b>bold</b>\n');
    await expect(first.getByLabel('Stderr')).toHaveText('<script>window.__injected = true</script>\n');
    await expect(page.getByTestId('injected')).toHaveCount(0);
    await expect(first.locator('img, b, script')).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __injected?: boolean }).__injected)).toBeUndefined();
  });

  test('output and errors render every character as typed', async ({ page }) => {
    await openProblem(page);
    await runCode(page, PRINTS);
    const ligatures = (node: Element) => getComputedStyle(node).fontVariantLigatures;
    expect(await results(page).first().getByLabel('Stdout').evaluate(ligatures)).toBe('none');
    await runCode(page, RAISES);
    expect(await page.getByTestId('case-error').evaluate(ligatures)).toBe('none');
  });
});

test.describe('errors', () => {
  test('an exception shows its type and message, the output before it, and the calls in the member code', async ({ page }) => {
    await openProblem(page);
    await runCode(page, RAISES);

    await expect(verdict(page)).toHaveText('Runtime Error');
    const first = results(page).first();
    await expect(first.getByTestId('case-error')).toHaveText('IndexError: list index out of range (line 3)');
    await expect(first.getByTestId('case-stdout')).toContainText('before the error');
    const lines = first.getByTestId('error-line');
    await expect(lines).toHaveText(['line 7 in two_sum', 'line 3 in helper']);
    await expect(results(page).nth(1)).toHaveAttribute('data-status', 'NOT_RUN');
  });

  test('a line of the error moves the cursor of the editor to it', async ({ page }) => {
    await openProblem(page);
    await runCode(page, RAISES);
    await page.getByRole('button', { name: 'Go to line 3 in helper in the editor' }).click();
    await expect(editor(page)).toBeFocused();
    await expect(page.locator('.cm-activeLine')).toHaveText('    return xs[5]  # raises');

    await page.getByRole('button', { name: 'Go to line 7 in two_sum in the editor' }).click();
    await expect(page.locator('.cm-activeLine')).toHaveText('    return helper(nums)');
    // The same line again, after the cursor moved away.
    await page.keyboard.press('Control+Home');
    await expect(page.locator('.cm-activeLine')).toHaveText('def helper(xs):');
    await page.getByRole('button', { name: 'Go to line 7 in two_sum in the editor' }).click();
    await expect(page.locator('.cm-activeLine')).toHaveText('    return helper(nums)');
    // Typing lands on that line.
    await page.keyboard.type('#');
    await expect(page.locator('.cm-activeLine')).toHaveText('#    return helper(nums)');
  });

  test('a line past the end of code that got shorter goes to the last line', async ({ page }) => {
    await openProblem(page);
    await runCode(page, RAISES);
    await editor(page).fill('def two_sum(nums, target):\n    return []');
    await page.getByRole('button', { name: 'Go to line 7 in two_sum in the editor' }).click();
    await expect(page.locator('.cm-activeLine')).toHaveText('    return []');
  });

  test('a syntax error shows its line, which leads to the editor too', async ({ page }) => {
    await openProblem(page);
    await runCode(page, BROKEN);
    await expect(verdict(page)).toHaveText('Runtime Error');
    await expect(page.getByTestId('case-error')).toHaveText("SyntaxError: expected ':' (line 1)");
    await expect(page.getByTestId('error-line')).toHaveText(['line 1']);
    await page.getByRole('button', { name: 'Go to line 1 in the editor' }).click();
    await expect(page.locator('.cm-activeLine')).toHaveText('def two_sum(nums, target)');
  });
});

test.describe('loading the Python environment', () => {
  test('the first run says it is loading Python, then that it is running; the next run only runs', async ({ page }) => {
    await openProblem(page, { gates: ['load', 'run'] });
    await editor(page).fill(CORRECT);
    // Every text the Run button and the Results panel show from here on.
    await page.evaluate(() => {
      const w = window as unknown as { __labels: string[]; __hints: string[] };
      w.__labels = [];
      w.__hints = [];
      const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Run')!;
      const panel = document.querySelector('section[aria-label="Results"]')!;
      const watch = (node: Element, into: string[]) =>
        new MutationObserver(() => {
          const text = node.textContent?.trim() ?? '';
          if (into.at(-1) !== text) into.push(text);
        }).observe(node, { childList: true, subtree: true, characterData: true });
      watch(button, w.__labels);
      watch(panel, w.__hints);
    });
    await runButton(page).click();

    const loading = page.getByRole('button', { name: 'Loading Python…' });
    await expect(loading).toBeVisible();
    await expect(loading).toBeDisabled();
    // Straight from Run to loading: the button and the panel never said it was running.
    const shown = await page.evaluate(() => {
      const w = window as unknown as { __labels: string[]; __hints: string[] };
      return { labels: w.__labels, hints: w.__hints };
    });
    expect(shown.labels).toEqual(['Loading Python…']);
    expect(shown.hints).toHaveLength(1);
    expect(shown.hints[0]).toContain('The first run downloads the Python runtime');
    await expect(page.getByText('The first run downloads the Python runtime')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Running…' })).toHaveCount(0);

    await release(page, 'load');
    await expect(page.getByRole('button', { name: 'Running…' })).toBeVisible();
    await expect(loading).toHaveCount(0);
    await expect(page.getByText('Running your code against the examples…')).toBeVisible();

    await release(page, 'run');
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(runButton(page)).toBeEnabled();
    expect(await phases(page)).toEqual(['loading', 'running']);

    // The environment is up: the second run never reports loading.
    await runButton(page).click();
    await expect(page.getByRole('button', { name: 'Running…' })).toBeVisible();
    await expect(loading).toHaveCount(0);
    await release(page, 'run');
    await expect(runButton(page)).toBeEnabled();
    expect(await phases(page)).toEqual(['loading', 'running', 'running']);
  });

  test('Submit reports loading the same way', async ({ page }) => {
    await openProblem(page, { gates: ['load'] });
    await editor(page).fill(CORRECT);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Loading Python…' })).toBeVisible();
    await expect(runButton(page)).toBeDisabled();
    await release(page, 'load');
    await expect(page.getByTestId('submission-result')).toBeVisible();
  });

  test('an environment that cannot be loaded is reported with a way to try again', async ({ page }) => {
    await openProblem(page, { failedLoads: 1 });
    await addCustomCase(page);
    await runCode(page, CORRECT);

    const alert = page.getByTestId('run-error');
    await expect(alert).toContainText('The Python environment could not be loaded.');
    await expect(alert).toContainText('Nothing was run. Check your connection and try again.');
    await expect(results(page)).toHaveCount(0);
    await expect(runButton(page)).toBeEnabled();

    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(verdict(page)).toHaveText('Accepted');
    await expect(customResult(page)).toContainText('[1, 2]');
    await expect(alert).toHaveCount(0);
    expect(await phases(page)).toEqual(['loading', 'loading', 'running', 'running']);
  });

  test('a failed Submit offers to submit again, not to run', async ({ page }) => {
    const requests = await openProblem(page, { failedLoads: 1 });
    await editor(page).fill(CORRECT);
    await page.getByRole('button', { name: 'Submit', exact: true }).click();
    await page.getByTestId('run-error').getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByTestId('submission-result')).toBeVisible();
    expect(requests.filter((r) => r.method() === 'POST' && r.url().endsWith('/submissions'))).toHaveLength(1);
  });

  test('an error that is not about loading offers no retry', async ({ page }) => {
    await openProblem(page);
    await page.evaluate(() => {
      const w = window as unknown as { __icsCodeRunner: { run: () => Promise<never> } };
      w.__icsCodeRunner.run = () => Promise.reject(new Error('The run was stopped.'));
    });
    await runCode(page, CORRECT);
    await expect(page.getByTestId('run-error')).toHaveText('The run was stopped.');
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
  });
});
