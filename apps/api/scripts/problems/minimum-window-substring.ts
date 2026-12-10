import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function minWindow(s: string, t: string): string {
  const need = new Map<string, number>();
  for (const c of t) need.set(c, (need.get(c) ?? 0) + 1);
  let missing = t.length;
  let bestStart = 0;
  let bestLength = s.length + 1;
  let left = 0;
  for (let right = 0; right < s.length; right += 1) {
    const entering = s.charAt(right);
    const before = need.get(entering) ?? 0;
    if (before > 0) missing -= 1;
    need.set(entering, before - 1);
    while (missing === 0) {
      if (right - left + 1 < bestLength) {
        bestStart = left;
        bestLength = right - left + 1;
      }
      const leaving = s.charAt(left);
      const after = (need.get(leaving) ?? 0) + 1;
      need.set(leaving, after);
      if (after > 0) missing += 1;
      left += 1;
    }
  }
  return bestLength <= s.length ? s.slice(bestStart, bestStart + bestLength) : '';
}

// `length` scrambled letters taken from `alphabet`.
function scrambled(length: number, alphabet: string, start: number): string {
  let seed = start;
  return Array.from({ length }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return alphabet.charAt(seed % alphabet.length);
  }).join('');
}

const ALL_LETTERS = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

// 5 * 10^4 letters in three blocks: every x comes before every y, with
// 10^4 other letters between them.
const BLOCKS = 'x'.repeat(20_000) + 'z'.repeat(10_000) + 'y'.repeat(20_000);

// 5 * 10^4 scrambled letters from a to d, and a text that asks for about
// four thousand of each.
const FOUR_LETTERS = scrambled(50_000, 'abcd', 1);
const FOUR_LETTERS_NEEDED = 'a'.repeat(4_000) + 'b'.repeat(4_100) + 'c'.repeat(3_900) + 'd'.repeat(4_050);

// 5 * 10^4 scrambled letters of both cases; the other text is the same
// letters backwards, so only the whole text has them all.
const EVERY_LETTER = scrambled(50_000, ALL_LETTERS, 7);
const EVERY_LETTER_BACKWARDS = [...EVERY_LETTER].reverse().join('');

export const minimumWindowSubstring: ProblemSeed = {
  slug: 'minimum-window-substring',
  title: 'Minimum Window Substring',
  libraryItem: {
    title: 'LeetCode 76 — Minimum Window Substring',
    url: 'https://leetcode.com/problems/minimum-window-substring/',
  },
  statement: `Você recebe dois textos, \`s\` e \`t\`, formados só por letras de \`a\` a \`z\` e de \`A\` a \`Z\`. Maiúscula e minúscula são letras diferentes: \`a\` não serve no lugar de \`A\`.

Um trecho de \`s\` é uma sequência de letras vizinhas em \`s\`, sem pular nenhuma. Um trecho **cobre** \`t\` quando tem todas as letras de \`t\`, na quantidade em que aparecem em \`t\` ou mais. A ordem das letras dentro do trecho não importa, e ele pode ter outras letras no meio. Para \`t = "aba"\`, o trecho precisa de pelo menos dois \`a\` e um \`b\`: \`"aab"\` cobre, \`"abXb"\` não.

Devolva o trecho mais curto de \`s\` que cobre \`t\`. Se nenhum trecho cobre, devolva o texto vazio \`""\`.

Em todos os testes em que existe resposta, ela é única: só um trecho de \`s\` tem o menor tamanho possível.

## Restrições

- \`1 <= len(s) <= 5 * 10^4\`
- \`1 <= len(t) <= 5 * 10^4\`
- \`t\` pode ser mais longo que \`s\`.

## Para ir além

Testar todos os trechos de \`s\` custa \`O(n²)\` ou mais. Dá para resolver em \`O(len(s) + len(t))\`, passando por cada letra de \`s\` um número fixo de vezes?`,
  functionName: 'min_window',
  params: [
    { name: 's', type: 'str' },
    { name: 't', type: 'str' },
  ],
  returnType: 'str',
  starterCode: `def min_window(s: str, t: str) -> str:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Fixe onde o trecho termina e pergunte qual é o começo mais à direita que ainda cobre \`t\`. Quando o fim avança uma letra, esse começo nunca precisa voltar para trás.',
    'Isso é uma janela com duas pontas que só andam para a direita: a ponta direita cresce até a janela cobrir \`t\`; então a esquerda encolhe enquanto a janela continuar cobrindo, e cada janela que cobre é candidata à resposta.',
    'Para saber se a janela cobre \`t\` sem recontar tudo, guarde quanto falta de cada letra (o valor fica negativo quando a janela tem sobra) e um número só com o total de letras de \`t\` ainda não atendidas. A janela cobre \`t\` quando esse total é zero.',
  ],
  solutionCode: `def min_window(s: str, t: str) -> str:
    need = {}
    for c in t:
        need[c] = need.get(c, 0) + 1
    missing = len(t)
    best_start, best_len = 0, len(s) + 1
    left = 0
    for right, c in enumerate(s):
        if need.get(c, 0) > 0:
            missing -= 1
        need[c] = need.get(c, 0) - 1
        while missing == 0:
            if right - left + 1 < best_len:
                best_start, best_len = left, right - left + 1
            need[s[left]] += 1
            if need[s[left]] > 0:
                missing += 1
            left += 1
    if best_len > len(s):
        return ""
    return s[best_start:best_start + best_len]
`,
  solutionExplanation: `A solução mantém uma janela \`s[left..right]\` e dois registros sobre ela. \`need[c]\` é quanto ainda falta da letra \`c\` para a janela cobrir \`t\`; fica negativo quando a janela tem mais \`c\` do que \`t\` pede, e as letras que não estão em \`t\` só assumem valores negativos ou zero. \`missing\` é o total de letras de \`t\` ainda não atendidas, contando repetições.

Quando uma letra entra pela direita, ela só diminui \`missing\` se ainda estava faltando (\`need[c] > 0\`). Uma letra que é sobra, ou que nem está em \`t\`, entra sem mexer em \`missing\`. É isso que faz as repetições serem respeitadas: o terceiro \`a\` não ajuda um \`t\` que pede dois.

Com \`missing == 0\`, a janela cobre \`t\`. Ela é comparada com a melhor até agora e a ponta esquerda avança uma letra. Se a letra que saiu fazia falta (\`need\` passou a ser positivo), a janela deixou de cobrir e o laço interno para; se era sobra, a janela menor ainda cobre e é testada também. Assim, para cada posição de \`right\`, a menor janela que termina ali e cobre \`t\` é sempre avaliada.

A ponta esquerda nunca volta: se uma janela que termina em \`right\` não cobre \`t\` a partir de \`left\`, janelas que terminavam antes e começavam em \`left\` também não cobriam.

\`best_len\` começa em \`len(s) + 1\`, um tamanho que nenhuma janela tem; se continuar assim no fim, nenhum trecho cobre \`t\` e a resposta é o texto vazio. Isso inclui o caso em que \`t\` é mais longo que \`s\`.

Tempo \`O(len(s) + len(t))\`: cada letra de \`s\` entra na janela uma vez e sai no máximo uma vez. Espaço \`O(k)\`, em que \`k\` é o número de letras diferentes nos dois textos, no máximo 52.`,
  examples: [
    { args: ['tbxaybca', 'abc'], expected: 'bca' },
    { args: ['abXaab', 'aba'], expected: 'aab' },
    { args: ['banana', 'bans'], expected: '' },
  ],
  battery: [
    { args: ['k', 'k'], expected: 'k' },
    { args: ['a', 'b'], expected: '' },
    { args: ['a', 'A'], expected: '' },
    { args: ['A', 'a'], expected: '' },
    { args: ['m', 'mm'], expected: '' },
    { args: ['ab', 'a'], expected: 'a' },
    { args: ['ab', 'b'], expected: 'b' },
    { args: ['ab', 'ab'], expected: 'ab' },
    { args: ['ab', 'ba'], expected: 'ab' },
    { args: ['ab', 'abc'], expected: '' },
    { args: ['aa', 'aa'], expected: 'aa' },
    { args: ['aab', 'aa'], expected: 'aa' },
    { args: ['baa', 'aa'], expected: 'aa' },
    { args: ['aba', 'aa'], expected: 'aba' },
    { args: ['abaa', 'aa'], expected: 'aa' },
    { args: ['aab', 'ab'], expected: 'ab' },
    { args: ['abb', 'ab'], expected: 'ab' },
    { args: ['abc', 'cba'], expected: 'abc' },
    { args: ['abc', 'abcd'], expected: '' },
    { args: ['abc', 'd'], expected: '' },
    { args: ['xyz', 'z'], expected: 'z' },
    { args: ['xyz', 'x'], expected: 'x' },
    { args: ['xyzz', 'zz'], expected: 'zz' },
    { args: ['aAb', 'A'], expected: 'A' },
    { args: ['aAb', 'a'], expected: 'a' },
    { args: ['uA', 'A'], expected: 'A' },
    { args: ['Bh', 'h'], expected: 'h' },
    { args: ['aAbBAb', 'AB'], expected: 'BA' },
    { args: ['abAB', 'Ab'], expected: 'bA' },
    { args: ['zzz', 'zzz'], expected: 'zzz' },
    { args: ['zzz', 'zzzz'], expected: '' },
    { args: ['qwerty', 'ytrewq'], expected: 'qwerty' },
    { args: ['abcab', 'cb'], expected: 'bc' },
    { args: ['xabbax', 'aab'], expected: 'abba' },
    { args: ['xaybzacb', 'abc'], expected: 'acb' },
    { args: ['abcxxxxcb', 'abc'], expected: 'abc' },
    { args: ['axxbxxcabxc', 'abc'], expected: 'cab' },
    { args: ['aaaaab', 'ab'], expected: 'ab' },
    { args: ['baaaaa', 'ab'], expected: 'ba' },
    { args: ['aaabcaa', 'aba'], expected: 'aab' },
    { args: ['abbbbbbac', 'abc'], expected: 'bac' },
    { args: ['cabbbbbba', 'abc'], expected: 'cab' },
    { args: ['aabbccab', 'abc'], expected: 'cab' },
    { args: ['abbca', 'abc'], expected: 'bca' },
    { args: ['abacbd', 'abcd'], expected: 'acbd' },
    { args: ['dabcab', 'abcd'], expected: 'dabc' },
    { args: ['bbaa', 'aba'], expected: 'baa' },
    { args: ['bbaac', 'abc'], expected: 'baac' },
    { args: ['xxaxxbxxabxx', 'ab'], expected: 'ab' },
    { args: ['bxxxxxxxxab', 'ab'], expected: 'ab' },
    { args: ['aXbXcXabc', 'abc'], expected: 'abc' },
    { args: ['bdab', 'ab'], expected: 'ab' },
    { args: ['cbad', 'ad'], expected: 'ad' },
    { args: ['babb', 'bbb'], expected: 'babb' },
    { args: ['aaab', 'aab'], expected: 'aab' },
    { args: ['ABCabc', 'cC'], expected: 'Cabc' },
    { args: ['abcABC', 'aA'], expected: 'abcA' },
    { args: ['zZzZz', 'ZZ'], expected: 'ZzZ' },
    { args: ['mississippi', 'sip'], expected: 'sip' },
    { args: ['mississippi', 'ssss'], expected: 'ssiss' },
    { args: ['mississippi', 'mp'], expected: 'mississip' },
    { args: ['mississippi', 'spm'], expected: 'mississip' },
    { args: ['thequickbrownfox', 'kcu'], expected: 'uick' },
    { args: ['thequickbrownfox', 'oo'], expected: 'ownfo' },
    { args: ['thequickbrownfox', 'xt'], expected: 'thequickbrownfox' },
    { args: ['a', 'Z'], expected: '' },
    { args: ['Zb', 'ab'], expected: '' },
    { args: ['aB', 'Ab'], expected: '' },
    { args: ['Za', 'aa'], expected: '' },
    { args: ['zA', 'AA'], expected: '' },
    { args: ['yZ', 'Z'], expected: 'Z' },
    { args: ['Az', 'z'], expected: 'z' },
    { args: ['zZ', 'Zz'], expected: 'zZ' },
    { args: ['QqQ', 'qq'], expected: '' },
    { args: [BLOCKS, 'xy'], expected: minWindow(BLOCKS, 'xy') },
    { args: [FOUR_LETTERS, FOUR_LETTERS_NEEDED], expected: minWindow(FOUR_LETTERS, FOUR_LETTERS_NEEDED) },
    { args: [EVERY_LETTER, EVERY_LETTER_BACKWARDS], expected: EVERY_LETTER },
    { args: ['q'.repeat(20_000), 'q'.repeat(20_001)], expected: '' },
  ],
};
