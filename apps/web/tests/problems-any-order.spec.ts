import { expect, test, type Page } from '@playwright/test';

const API_BASE = 'http://localhost:3001';
const member = {
  id: 'me-1', name: 'Eduardo Santos', email: 'eduardo@test.com',
  role: 'MEMBER', pictureUrl: null, privacyAcceptedAt: '2026-01-01T00:00:00Z',
  whatsappPhone: '+5511999999999', targetTrack: 'BIG_TECH', googleConnected: true,
};

const groupAnagrams = {
  slug: 'group-anagrams', title: 'Group Anagrams', language: 'python',
  statement: 'Separe as palavras de `strs` em grupos de anagramas.\n\nA ordem não importa.',
  functionName: 'group_anagrams',
  params: [{ name: 'strs', type: 'list[str]' }],
  returnType: 'list[list[str]]',
  starterCode: 'def group_anagrams(strs: list[str]) -> list[list[str]]:\n    # Write your solution here\n    pass\n',
  comparison: 'ANY_ORDER_NESTED',
  difficulty: 'MEDIUM', sourceUrl: 'https://leetcode.com/problems/group-anagrams/',
  examples: [
    { args: [['eat', 'tea', 'tan', 'ate', 'nat', 'bat']], expected: [['eat', 'tea', 'ate'], ['tan', 'nat'], ['bat']] },
    { args: [['a', 'a']], expected: [['a', 'a']] },
    { args: [['']], expected: [['']] },
  ],
};

const topK = {
  slug: 'top-k-frequent-elements', title: 'Top K Frequent Elements', language: 'python',
  statement: 'Devolva os `k` valores que mais se repetem em `nums`.\n\nA ordem não importa.',
  functionName: 'top_k_frequent',
  params: [{ name: 'nums', type: 'list[int]' }, { name: 'k', type: 'int' }],
  returnType: 'list[int]',
  starterCode: 'def top_k_frequent(nums: list[int], k: int) -> list[int]:\n    # Write your solution here\n    pass\n',
  comparison: 'ANY_ORDER_OUTER',
  difficulty: 'MEDIUM', sourceUrl: 'https://leetcode.com/problems/top-k-frequent-elements/',
  examples: [
    { args: [[1, 1, 1, 2, 2, 3], 2], expected: [1, 2] },
    { args: [[4, 4, 4, 4, -1, -1, 7, 7, 7], 2], expected: [4, 7] },
    { args: [[1], 1], expected: [1] },
  ],
};

// The same problem declared with exact comparison, as a control.
const topKExact = { ...topK, slug: 'top-k-exact', comparison: 'EXACT' };

const PROBLEMS = [groupAnagrams, topK, topKExact];

/**
 * Code for the fake runner: it executes nothing and returns, for case i,
 * `outputs[i]` as the function's return value.
 */
const returning = (outputs: unknown[]) => `def solution(*args):\n    pass\n# returns: ${JSON.stringify(outputs)}`;

async function mockProblemPages(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('ics_access_token', 'problems-token');
    type Execution = { actual: unknown; stdout: string; error: string | null; timedOut: boolean; elapsedMs: number };
    // Injected through the CodeRunner seam: the page resolves its runner from here.
    (window as unknown as { __icsCodeRunner: unknown }).__icsCodeRunner = {
      async run(request: {
        code: string;
        cases: { args: unknown[] }[];
        stopWhen?: (execution: Execution, index: number) => boolean;
      }): Promise<Execution[]> {
        const outputs = JSON.parse(request.code.split('# returns: ')[1] ?? '[]') as unknown[];
        const executions: Execution[] = [];
        for (const index of request.cases.keys()) {
          const execution = { actual: outputs[index] ?? null, stdout: '', error: null, timedOut: false, elapsedMs: 1 };
          executions.push(execution);
          if (request.stopWhen?.(execution, index)) break;
        }
        return executions;
      },
    };
  });
  await page.route(`${API_BASE}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/me') return route.fulfill({ json: member });
    const problem = PROBLEMS.find((p) => path === `/problems/${p.slug}`);
    if (problem) return route.fulfill({ json: problem });
    return route.fulfill({ json: {} });
  });
}

const results = (page: Page) => page.getByTestId('case-result');
const verdict = (page: Page) => page.getByTestId('verdict');

async function runCode(page: Page, code: string) {
  await page.getByRole('textbox', { name: 'Code editor' }).fill(code);
  await page.getByRole('button', { name: 'Run' }).click();
}

/** Runs code whose first case returns `output` and expects it to be the failing case. */
async function expectWrongAnswer(page: Page, output: unknown, shown: string) {
  await runCode(page, returning([output]));
  await expect(verdict(page)).toHaveText('Wrong Answer');
  await expect(results(page).first()).toHaveAttribute('data-status', 'WRONG_ANSWER');
  await expect(results(page).first()).toContainText(shown);
  await expect(results(page).nth(1)).toHaveAttribute('data-status', 'NOT_RUN');
}

test.describe('order free in every list (Group Anagrams)', () => {
  test.beforeEach(async ({ page }) => {
    await mockProblemPages(page);
    await page.goto('/me/problems/group-anagrams');
    await expect(page.getByRole('heading', { level: 1, name: 'Group Anagrams' })).toBeVisible();
  });

  test('the statement says the output is accepted in any order', async ({ page }) => {
    await expect(page.getByTestId('order-note')).toHaveText(
      'The output is accepted in any order, in the outer list and inside each inner list.',
    );
  });

  test('groups and words in a different order are Accepted', async ({ page }) => {
    await runCode(page, returning([[['bat'], ['nat', 'tan'], ['ate', 'eat', 'tea']], [['a', 'a']], [['']]]));

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByText('3/3 cases passed')).toBeVisible();
    for (const row of await results(page).all()) await expect(row).toHaveAttribute('data-status', 'PASSED');
    // The output is shown as returned, next to the stored expected order.
    await expect(results(page).first()).toContainText('[["eat", "tea", "ate"], ["tan", "nat"], ["bat"]]');
    await expect(results(page).first()).toContainText('[["bat"], ["nat", "tan"], ["ate", "eat", "tea"]]');
  });

  test('the expected order itself is Accepted', async ({ page }) => {
    await runCode(page, returning(groupAnagrams.examples.map((e) => e.expected)));
    await expect(verdict(page)).toHaveText('Accepted');
  });

  test('a missing word is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [['bat'], ['nat', 'tan'], ['ate', 'eat']], '[["bat"], ["nat", "tan"], ["ate", "eat"]]');
  });

  test('a missing group is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [['nat', 'tan'], ['ate', 'eat', 'tea']], '[["nat", "tan"], ["ate", "eat", "tea"]]');
  });

  test('an extra group is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [['bat'], ['nat', 'tan'], ['ate', 'eat', 'tea'], []], '["ate", "eat", "tea"], []]');
  });

  test('a duplicated word is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [['bat', 'bat'], ['nat', 'tan'], ['ate', 'eat', 'tea']], '[["bat", "bat"]');
  });

  test('a word placed in another group is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [['bat', 'tan'], ['nat'], ['ate', 'eat', 'tea']], '[["bat", "tan"], ["nat"]');
  });

  test('a repeated input word must be repeated in the output', async ({ page }) => {
    await runCode(page, returning([groupAnagrams.examples[0].expected, [['a']], [['']]]));
    await expect(verdict(page)).toHaveText('Wrong Answer');
    await expect(page.getByText('1/3 cases passed')).toBeVisible();
    await expect(results(page).nth(1)).toHaveAttribute('data-status', 'WRONG_ANSWER');
  });
});

test.describe('order free in the outer list (Top K Frequent Elements)', () => {
  test.beforeEach(async ({ page }) => {
    await mockProblemPages(page);
    await page.goto('/me/problems/top-k-frequent-elements');
    await expect(page.getByRole('heading', { level: 1, name: 'Top K Frequent Elements' })).toBeVisible();
  });

  test('the statement says the output list is accepted in any order', async ({ page }) => {
    await expect(page.getByTestId('order-note')).toHaveText('The output list is accepted in any order.');
  });

  test('the values in a different order are Accepted', async ({ page }) => {
    await runCode(page, returning([[2, 1], [7, 4], [1]]));

    await expect(verdict(page)).toHaveText('Accepted');
    await expect(page.getByText('3/3 cases passed')).toBeVisible();
    await expect(results(page).first()).toContainText('[1, 2]');
    await expect(results(page).first()).toContainText('[2, 1]');
  });

  test('a missing value is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [2], '[2]');
  });

  test('an extra value is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [2, 1, 3], '[2, 1, 3]');
  });

  test('a duplicated value is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [2, 1, 1], '[2, 1, 1]');
  });

  test('a different value is Wrong Answer', async ({ page }) => {
    await expectWrongAnswer(page, [3, 1], '[3, 1]');
  });
});

test.describe('exact comparison', () => {
  test('the same values in a different order are Wrong Answer, and no order note is shown', async ({ page }) => {
    await mockProblemPages(page);
    await page.goto('/me/problems/top-k-exact');
    await expect(page.getByRole('heading', { level: 1, name: 'Top K Frequent Elements' })).toBeVisible();
    await expect(page.getByTestId('order-note')).toHaveCount(0);

    await expectWrongAnswer(page, [2, 1], '[2, 1]');
    await runCode(page, returning(topK.examples.map((e) => e.expected)));
    await expect(verdict(page)).toHaveText('Accepted');
  });
});
