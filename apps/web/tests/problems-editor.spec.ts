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
  starterCode: 'def two_sum(nums: list[int], target: int) -> list[int]:\n    # Write your solution here\n    pass\n',
  comparison: 'EXACT', difficulty: 'EASY', sourceUrl: 'https://leetcode.com/problems/two-sum/',
  examples: [{ args: [[2, 7, 11, 15], 9], expected: [0, 1] }],
};

// One token of every category the editor colours.
const SAMPLE = `import math
from collections import defaultdict

class Solution:
    """Docstring here."""

    @staticmethod
    def two_sum(nums: list[int], target: int) -> list[int]:
        seen: dict[int, int] = {}
        for i, x in enumerate(nums):  # comment
            if target - x in seen and x != 0:
                return [seen[target - x], i]
            seen[x] = i
        label = f"none for {target}"
        print(label, len(nums), 3.14, True, None)
        return []

    def push(self, item):
        self.items.append(helper(item))
        return self.size
`;

async function openEditor(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.addInitScript((value) => {
    localStorage.setItem('ics_access_token', 'problems-token');
    localStorage.setItem('ics-theme', value);
  }, theme);
  await page.route(`${API_BASE}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/me') return route.fulfill({ json: member });
    if (path === '/problems/two-sum') return route.fulfill({ json: problem });
    return route.fulfill({ json: {} });
  });
  await page.goto('/me/problems/two-sum');
  await expect(editor(page)).toContainText('def two_sum');
}

const editor = (page: Page) => page.getByRole('textbox', { name: 'Code editor' });

/** Computed colour of the first token whose text is exactly `text`; of plain code when `text` is null. */
async function colorOf(page: Page, text: string | null): Promise<string> {
  return editor(page).evaluate((content, wanted) => {
    if (wanted === null) return getComputedStyle(content.querySelector('.cm-line')!).color;
    const spans = Array.from(content.querySelectorAll('.cm-line span'));
    const span = spans.find((candidate) => candidate.textContent === wanted);
    if (!span) throw new Error(`no token with the text ${JSON.stringify(wanted)}`);
    return getComputedStyle(span).color;
  }, text);
}

// Category → a token of the sample that belongs to it.
const TOKENS: Record<string, string | null> = {
  plain: null,
  keyword: 'def',
  control: 'return',
  function: 'two_sum',
  type: 'int',
  builtin: 'enumerate',
  property: 'size',
  string: 'f"none for ',
  number: '3.14',
  comment: '# comment',
  decorator: '@staticmethod',
  self: 'self',
  operator: '!=',
};

async function palette(page: Page): Promise<Record<string, string>> {
  const entries: [string, string][] = [];
  for (const [category, text] of Object.entries(TOKENS)) entries.push([category, await colorOf(page, text)]);
  return Object.fromEntries(entries);
}

for (const theme of ['light', 'dark'] as const) {
  test(`gives every token category its own colour in the ${theme} theme`, async ({ page }) => {
    await openEditor(page, theme);
    await editor(page).fill(SAMPLE);
    await expect(editor(page).locator('.cm-py-self').first()).toBeVisible();

    const colors = await palette(page);
    expect(new Set(Object.values(colors)).size, JSON.stringify(colors)).toBe(Object.keys(TOKENS).length);

    // Tokens of one category share its colour, wherever they come from.
    expect(await colorOf(page, 'helper')).toBe(colors.function);
    expect(await colorOf(page, 'append')).toBe(colors.function);
    expect(await colorOf(page, 'Solution')).toBe(colors.type);
    expect(await colorOf(page, 'dict')).toBe(colors.type);
    expect(await colorOf(page, 'len')).toBe(colors.builtin);
    expect(await colorOf(page, '"""Docstring here."""')).toBe(colors.string);
    expect(await colorOf(page, 'True')).toBe(colors.number);
    expect(await colorOf(page, 'None')).toBe(colors.number);
    expect(await colorOf(page, 'class')).toBe(colors.keyword);
    expect(await colorOf(page, 'for')).toBe(colors.control);
    expect(await colorOf(page, '->')).toBe(colors.operator);
    expect(await colorOf(page, '(')).not.toBe(colors.plain);
  });
}

test('follows the app theme when it changes', async ({ page }) => {
  await openEditor(page, 'light');
  await editor(page).fill(SAMPLE);
  const light = await palette(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await expect.poll(() => colorOf(page, null)).not.toBe(light.plain);
  const dark = await palette(page);
  for (const category of Object.keys(TOKENS)) expect(dark[category], category).not.toBe(light[category]);
});

test('renders code without ligatures, and leaves the statement typography alone', async ({ page }) => {
  await openEditor(page);
  const style = await editor(page).evaluate((content) => {
    const computed = getComputedStyle(content);
    return { ligatures: computed.fontVariantLigatures, features: computed.fontFeatureSettings };
  });
  expect(style.ligatures).toBe('none');
  expect(style.features).toContain('"liga" 0');
  expect(style.features).toContain('"calt" 0');

  const prose = await page
    .getByText('Você recebe uma lista de inteiros')
    .evaluate((node) => getComputedStyle(node).fontVariantLigatures);
  expect(prose).not.toBe('none');
});

test('indents after a colon, and Tab indents by four spaces', async ({ page }) => {
  await openEditor(page);
  await editor(page).fill('');
  await editor(page).pressSequentially('def f(x):');
  await page.keyboard.press('Enter');
  await editor(page).pressSequentially('y = 1');
  await page.keyboard.press('Tab');
  await editor(page).pressSequentially('# end');
  await expect(editor(page).locator('.cm-line')).toHaveText(['def f(x):', '    y = 1   # end']);
  await expect(editor(page)).toBeFocused();

  // With a selection, Tab indents the lines and Shift-Tab takes it back.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Tab');
  await expect(editor(page).locator('.cm-line')).toHaveText(['    def f(x):', '        y = 1   # end']);
  await page.keyboard.press('Shift+Tab');
  await expect(editor(page).locator('.cm-line')).toHaveText(['def f(x):', '    y = 1   # end']);
});

test('lets the keyboard leave the editor with Escape then Tab', async ({ page }) => {
  await openEditor(page);
  await editor(page).click();
  await page.keyboard.press('Tab');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(editor(page)).not.toBeFocused();
  await expect(editor(page)).toHaveAccessibleDescription(/Escape, then Tab/);
});

test('highlights the active line and the bracket that matches the cursor', async ({ page }) => {
  await openEditor(page);
  await editor(page).fill('print(len([1, 2]))');
  await page.keyboard.press('ControlOrMeta+End');
  await expect(editor(page).locator('.cm-activeLine')).toHaveText('print(len([1, 2]))');
  await expect(editor(page).locator('.cm-matchingBracket')).toHaveText(['(', ')']);

  const backgrounds = await editor(page).evaluate((content) => ({
    line: getComputedStyle(content.querySelector('.cm-activeLine')!).backgroundColor,
    bracket: getComputedStyle(content.querySelector('.cm-matchingBracket')!).backgroundColor,
    editor: getComputedStyle(content.closest('.cm-editor')!).backgroundColor,
  }));
  expect(backgrounds.line).not.toBe(backgrounds.editor);
  expect(backgrounds.bracket).not.toBe(backgrounds.editor);
  expect(backgrounds.bracket).not.toBe('rgba(0, 0, 0, 0)');
});
