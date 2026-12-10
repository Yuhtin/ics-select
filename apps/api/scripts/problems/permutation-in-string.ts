import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function hasPermutation(s1: string, s2: string): boolean {
  if (s1.length > s2.length) return false;
  const balance = Array.from({ length: 26 }, () => 0);
  const bump = (text: string, index: number, delta: number): void => {
    const letter = text.charCodeAt(index) - 97;
    balance[letter] = (balance[letter] ?? 0) + delta;
  };
  for (let i = 0; i < s1.length; i += 1) {
    bump(s1, i, 1);
    bump(s2, i, -1);
  }
  if (balance.every((b) => b === 0)) return true;
  for (let i = s1.length; i < s2.length; i += 1) {
    bump(s2, i, -1);
    bump(s2, i - s1.length, 1);
    if (balance.every((b) => b === 0)) return true;
  }
  return false;
}

// `length` scrambled letters taken from `alphabet`.
function scrambled(length: number, alphabet: string, start: number): string {
  let seed = start;
  return Array.from({ length }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return alphabet.charAt(seed % alphabet.length);
  }).join('');
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

// 75000 scrambled letters, and a second string of 80000 letters in which
// every stretch of that size has the same letters except for one: the first
// string backwards with its first letter replaced, followed by its own first
// 5000 letters again.
const LONG_NEEDLE = scrambled(75_000, ALPHABET, 567);
const BACKWARDS = LONG_NEEDLE.split('').reverse().join('');
const ONE_LETTER_OFF = (BACKWARDS.startsWith('a') ? 'b' : 'a') + BACKWARDS.slice(1);
const NEAR_MISSES = ONE_LETTER_OFF + ONE_LETTER_OFF.slice(0, 5_000);

// A search where the only stretch that matches is the last one: 5000
// scrambled letters followed by the first string written backwards.
const NEEDLE_AT_THE_END = scrambled(75_000, ALPHABET, 2_567);
const HAYSTACK_WITH_ENDING = scrambled(5_000, ALPHABET, 3_567) + NEEDLE_AT_THE_END.split('').reverse().join('');

// A short first string against 10^5 scrambled letters of a three-letter alphabet.
const SHORT_NEEDLE = 'k'.repeat(14) + 'l';
const THREE_LETTER_HAYSTACK = scrambled(100_000, 'klm', 4_567);

export const permutationInString: ProblemSeed = {
  slug: 'permutation-in-string',
  title: 'Permutation in String',
  libraryItem: {
    title: 'LeetCode 567 — Permutation In String',
    url: 'https://leetcode.com/problems/permutation-in-string/',
  },
  statement: `Você recebe duas strings, \`s1\` e \`s2\`, formadas só por letras minúsculas de \`a\` a \`z\`. Diga se \`s2\` tem algum trecho que é uma reordenação de \`s1\`.

Um trecho de \`s2\` é uma sequência de letras vizinhas, sem pular nenhuma. Uma reordenação de \`s1\` usa exatamente as mesmas letras de \`s1\`, cada uma na mesma quantidade, em qualquer ordem; a própria \`s1\` conta como reordenação de si mesma.

Por exemplo, \`"namorada"\` tem o trecho \`"amor"\`, que é uma reordenação de \`"roma"\`. Já \`"tapioca"\` tem todas as letras de \`"pato"\`, mas nunca as quatro juntas em um trecho de quatro letras.

Se \`s1\` é mais longa que \`s2\`, a resposta é \`False\`.

Devolva \`True\` se existe um trecho assim e \`False\` se não existe.

## Restrições

- \`1 <= len(s1) <= 10^5\`
- \`1 <= len(s2) <= 10^5\`
- \`s1\` e \`s2\` só têm letras minúsculas de \`a\` a \`z\`.

## Para ir além

Ordenar ou recontar cada trecho de \`s2\` com o tamanho de \`s1\` funciona, mas refaz quase todo o trabalho a cada passo. Consegue aproveitar a contagem do trecho anterior?`,
  functionName: 'check_inclusion',
  params: [
    { name: 's1', type: 'str' },
    { name: 's2', type: 'str' },
  ],
  returnType: 'bool',
  starterCode: `def check_inclusion(s1: str, s2: str) -> bool:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Duas strings são reordenações uma da outra quando têm a mesma quantidade de cada letra. A ordem não importa, então não é preciso gerar reordenação nenhuma: basta comparar contagens.',
    'Todo trecho que interessa tem exatamente `len(s1)` letras. Pense em uma janela desse tamanho deslizando sobre `s2`, uma posição por vez.',
    'Quando a janela anda uma posição, só duas contagens mudam: a da letra que entrou pela direita e a da letra que saiu pela esquerda. Atualize essas duas em vez de contar a janela inteira de novo, e compare com as contagens de `s1` a cada passo, sem esquecer a primeira janela nem a última.',
  ],
  solutionCode: `def check_inclusion(s1: str, s2: str) -> bool:
    m, n = len(s1), len(s2)
    if m > n:
        return False
    need = [0] * 26
    window = [0] * 26
    for i in range(m):
        need[ord(s1[i]) - ord("a")] += 1
        window[ord(s2[i]) - ord("a")] += 1
    if window == need:
        return True
    for i in range(m, n):
        window[ord(s2[i]) - ord("a")] += 1
        window[ord(s2[i - m]) - ord("a")] -= 1
        if window == need:
            return True
    return False
`,
  solutionExplanation: `Um trecho de \`s2\` é uma reordenação de \`s1\` exatamente quando os dois têm a mesma quantidade de cada letra. Então basta comparar contagens, e só os trechos de tamanho \`len(s1)\` interessam.

\`need\` guarda quantas vezes cada letra aparece em \`s1\`. \`window\` guarda o mesmo para uma janela de \`len(s1)\` letras de \`s2\`, que começa nas primeiras posições e desliza para a direita. A cada passo a letra \`s2[i]\` entra e a letra \`s2[i - m]\` sai: duas atualizações, em vez de recontar a janela inteira.

Depois de cada movimento as duas listas são comparadas. Se em algum momento são iguais, a janela atual é uma reordenação de \`s1\`. A primeira janela é conferida antes do laço, e o laço vai até a última letra de \`s2\`, de modo que a última janela também é conferida.

Se \`s1\` é mais longa que \`s2\`, nenhuma janela cabe e a resposta é \`False\`.

Tempo \`O(len(s1) + len(s2))\`: cada comparação olha 26 posições, uma constante. Espaço \`O(1)\`.`,
  examples: [
    { args: ['roma', 'namorada'], expected: true },
    { args: ['pato', 'tapioca'], expected: false },
    { args: ['banana', 'ana'], expected: false },
  ],
  battery: [
    { args: ['a', 'a'], expected: true },
    { args: ['a', 'b'], expected: false },
    { args: ['a', 'ba'], expected: true },
    { args: ['ab', 'a'], expected: false },
    { args: ['ab', 'ba'], expected: true },
    { args: ['ab', 'ab'], expected: true },
    { args: ['ab', 'acb'], expected: false },
    { args: ['ab', 'aab'], expected: true },
    { args: ['ab', 'bba'], expected: true },
    { args: ['aab', 'abab'], expected: true },
    { args: ['aab', 'abb'], expected: false },
    { args: ['abb', 'aab'], expected: false },
    { args: ['abc', 'cab'], expected: true },
    { args: ['abc', 'abdc'], expected: false },
    { args: ['abc', 'xxbca'], expected: true },
    { args: ['abc', 'cbaxx'], expected: true },
    { args: ['abc', 'xacbx'], expected: true },
    { args: ['abc', 'aabbcc'], expected: false },
    { args: ['abc', 'abab'], expected: false },
    { args: ['aabb', 'abab'], expected: true },
    { args: ['aabb', 'ababa'], expected: true },
    { args: ['aabc', 'abcabc'], expected: true },
    { args: ['aabc', 'bcaab'], expected: true },
    { args: ['ad', 'bc'], expected: false },
    { args: ['bc', 'ad'], expected: false },
    { args: ['ac', 'bb'], expected: false },
    { args: ['ad', 'bb'], expected: false },
    { args: ['bab', 'bbba'], expected: true },
    { args: ['abcb', 'ababbc'], expected: true },
    { args: ['aabc', 'abaacb'], expected: true },
    { args: ['abc', 'ab'], expected: false },
    { args: ['aaa', 'aa'], expected: false },
    { args: ['aa', 'aba'], expected: false },
    { args: ['aaa', 'aabaa'], expected: false },
    { args: ['aaa', 'aabaaa'], expected: true },
    { args: ['xyz', 'zyxwvut'], expected: true },
    { args: ['xyz', 'tuvwxzy'], expected: true },
    { args: ['abcd', 'dcbaabcd'], expected: true },
    { args: ['abcd', 'abxcdabdc'], expected: true },
    { args: ['aabbcc', 'abcabc'], expected: true },
    { args: ['aabbcc', 'abcabd'], expected: false },
    { args: ['abab', 'aabbbbaa'], expected: true },
    { args: ['ba', 'aaaaaaab'], expected: true },
    { args: ['ba', 'abbbbbbb'], expected: true },
    { args: ['carro', 'arrocorar'], expected: true },
    { args: ['carro', 'orcacorac'], expected: false },
    { args: ['abcdefghij', 'jihgfedcba'], expected: true },
    { args: ['abcdefghij', 'jihgfedcbb'], expected: false },
    { args: ['abcdefghijklm', 'zzmlkjihgfedcbazz'], expected: true },
    { args: ['aaaaaaaab', 'aaaabaaaaaaaa'], expected: true },
    { args: ['aaaaaaaab', 'aaaabaaabaaaa'], expected: false },
    { args: ['aehl', 'bcjk'], expected: false },
    { args: ['aabcc', 'abbbc'], expected: false },
    { args: ['aff', 'bbi'], expected: false },
    { args: ['al', 'ij'], expected: false },
    { args: ['afgqrw', 'bckmuv'], expected: false },
    { args: ['bckmuv', 'xafgqrwx'], expected: false },
    { args: [LONG_NEEDLE, NEAR_MISSES], expected: hasPermutation(LONG_NEEDLE, NEAR_MISSES) },
    { args: [NEEDLE_AT_THE_END, HAYSTACK_WITH_ENDING], expected: hasPermutation(NEEDLE_AT_THE_END, HAYSTACK_WITH_ENDING) },
    { args: [SHORT_NEEDLE, THREE_LETTER_HAYSTACK], expected: hasPermutation(SHORT_NEEDLE, THREE_LETTER_HAYSTACK) },
  ],
};
