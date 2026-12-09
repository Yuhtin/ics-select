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

/** The exact text of every line: `toHaveText` would collapse the spaces being counted. */
const lines = (page: Page) => editor(page).locator('.cm-line').allTextContents();

/**
 * Makes `text` the whole document. Filling over a document whose last line
 * has text leaves an empty line after a single-line `text`; it is removed.
 */
async function replaceAll(page: Page, text: string) {
  await editor(page).fill(text);
  if ((await lines(page)).length > text.split('\n').length) {
    await page.keyboard.press('ControlOrMeta+End');
    await page.keyboard.press('Backspace');
  }
  await expect.poll(() => lines(page)).toEqual(text.split('\n'));
}

test('indents after a colon, and Tab indents by four spaces', async ({ page }) => {
  await openEditor(page);
  await editor(page).fill('');
  await editor(page).pressSequentially('def f(x):');
  await page.keyboard.press('Enter');
  await editor(page).pressSequentially('y = 1');
  await page.keyboard.press('Tab');
  await editor(page).pressSequentially('# end');
  await expect.poll(() => lines(page)).toEqual(['def f(x):', '    y = 1   # end']);
  await expect(editor(page)).toBeFocused();

  // With a selection, Tab indents the lines and Shift-Tab takes it back.
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Tab');
  await expect.poll(() => lines(page)).toEqual(['    def f(x):', '        y = 1   # end']);
  await page.keyboard.press('Shift+Tab');
  await expect.poll(() => lines(page)).toEqual(['def f(x):', '    y = 1   # end']);
});

test('Tab takes every cursor to its own next stop, counting a tab character as its width', async ({ page }) => {
  await openEditor(page);
  await replaceAll(page, '\tq');
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('Tab');
  await page.keyboard.type('|');
  await expect.poll(() => lines(page)).toEqual(['\tq   |']);

  await editor(page).fill('a\nbbb\nccccc');
  const rows = editor(page).locator('.cm-line');
  // A click past the end of a line puts the cursor at its end; Control adds a cursor.
  const pastTheEnd = async (index: number) => {
    const box = (await rows.nth(index).boundingBox())!;
    return { x: box.x + box.width - 8, y: box.y + box.height / 2 };
  };
  const [first, second, third] = [await pastTheEnd(0), await pastTheEnd(1), await pastTheEnd(2)];
  await page.mouse.click(first.x, first.y);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.click(second.x, second.y);
  await page.mouse.click(third.x, third.y);
  await page.keyboard.up('ControlOrMeta');
  await page.keyboard.press('Tab');
  await page.keyboard.type('|');
  await expect.poll(() => lines(page)).toEqual(['a   |', 'bbb |', 'ccccc   |']);
});

test('lets the keyboard leave the editor with Escape then Tab, and says so while it has focus', async ({ page }) => {
  await openEditor(page);
  const hint = page.getByTestId('editor-keyboard-hint');
  await expect(hint).toHaveText('Tab indents. Press Escape, then Tab, to leave the editor.');
  await expect(hint).toHaveCSS('opacity', '0');

  await editor(page).click();
  await expect(hint).toHaveCSS('opacity', '1');
  await expect(editor(page)).toHaveAccessibleDescription(/Escape, then Tab/);

  await page.keyboard.press('Tab');
  await expect(editor(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await expect(editor(page)).not.toBeFocused();
  await expect(hint).toHaveCSS('opacity', '0');
});

/** Alpha of a computed colour: `rgb(...)` is opaque, `rgba(..., a)` carries it. */
const alphaOf = (color: string) => {
  const parts = color.match(/[\d.]+/g) ?? [];
  return color.startsWith('rgba') && parts.length === 4 ? Number(parts[3]) : 1;
};

test('highlights the active line and the bracket that matches the cursor', async ({ page }) => {
  await openEditor(page);
  await replaceAll(page, 'print(len([1, 2]))');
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

for (const theme of ['light', 'dark'] as const) {
  test(`shows a selection made on the cursor's line in the ${theme} theme`, async ({ page }) => {
    await openEditor(page, theme);
    await editor(page).fill('first = 1\ntotal = compute(values)\nlast = 3');

    // What is painted for the selection, and the line it lies on.
    const painted = () =>
      editor(page).evaluate((content) => {
        const root = content.closest('.cm-editor')!;
        const line = content.querySelector('.cm-activeLine')!;
        const lineBox = line.getBoundingClientRect();
        const pieces = Array.from(root.querySelectorAll('.cm-selectionLayer .cm-selectionBackground')).map((piece) => {
          const box = piece.getBoundingClientRect();
          return { width: box.width, insideLine: box.top >= lineBox.top - 1 && box.bottom <= lineBox.bottom + 1 };
        });
        const piece = root.querySelector('.cm-selectionLayer .cm-selectionBackground');
        return {
          lineText: line.textContent,
          lineBackground: getComputedStyle(line).backgroundColor,
          selectionBackground: piece ? getComputedStyle(piece).backgroundColor : null,
          pieces,
        };
      });

    for (const select of [
      () => editor(page).getByText('compute', { exact: true }).dblclick(),
      async () => {
        await page.keyboard.press('Home');
        for (let i = 0; i < 5; i++) await page.keyboard.press('Shift+ArrowRight');
      },
    ]) {
      await select();
      await expect.poll(async () => (await painted()).pieces.length).toBe(1);
      const state = await painted();
      expect(state.lineText).toBe('total = compute(values)');
      expect(state.pieces[0].insideLine).toBe(true);
      expect(state.pieces[0].width).toBeGreaterThan(20);
      // The selection is drawn under the lines, so the line over it must let it through.
      const lineAlpha = alphaOf(state.lineBackground);
      expect(lineAlpha).toBeGreaterThan(0);
      expect(lineAlpha).toBeLessThan(0.5);
      expect(alphaOf(state.selectionBackground!)).toBeGreaterThan(lineAlpha);
    }
  });
}
