import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function longestAfterReplacements(s: string, k: number): number {
  const count = new Map<string, number>();
  let left = 0;
  let top = 0;
  for (let right = 0; right < s.length; right += 1) {
    const ch = s.charAt(right);
    const now = (count.get(ch) ?? 0) + 1;
    count.set(ch, now);
    top = Math.max(top, now);
    if (right - left + 1 - top > k) {
      const out = s.charAt(left);
      count.set(out, (count.get(out) ?? 0) - 1);
      left += 1;
    }
  }
  return s.length - left;
}

// `length` scrambled letters taken from `alphabet`.
function scrambled(length: number, alphabet: string, start: number): string {
  let seed = start;
  return Array.from({ length }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return alphabet.charAt(seed % alphabet.length);
  }).join('');
}

// Three strings of the largest allowed size, 5 * 10^4 letters: two letters taking
// turns, scrambled letters of the whole alphabet with a large budget, and
// scrambled letters of a three-letter alphabet with a small one.
const TAKING_TURNS = 'AB'.repeat(25_000);
const WHOLE_ALPHABET = scrambled(50_000, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 424);
const THREE_LETTERS = scrambled(50_000, 'KLM', 2_024);

export const longestRepeatingCharacterReplacement: ProblemSeed = {
  slug: 'longest-repeating-character-replacement',
  title: 'Longest Repeating Character Replacement',
  libraryItem: {
    title: 'LeetCode 424 — Longest Repeating Character Replacement',
    url: 'https://leetcode.com/problems/longest-repeating-character-replacement/',
  },
  statement: `Você recebe uma string \`s\`, formada só por letras maiúsculas de \`A\` a \`Z\`, e um inteiro \`k\`.

Você pode fazer até \`k\` trocas. Cada troca escolhe uma posição de \`s\` e põe ali outra letra maiúscula qualquer. Não é obrigatório usar as \`k\` trocas.

Depois das trocas, procure o trecho mais longo formado por uma única letra repetida: posições vizinhas, todas com a mesma letra. Devolva o maior comprimento que esse trecho pode ter, escolhendo as trocas da melhor maneira.

A resposta nunca passa de \`len(s)\`: as trocas mudam letras, não acrescentam posições.

## Restrições

- \`1 <= len(s) <= 5 * 10^4\`
- \`s\` só tem letras maiúsculas de \`A\` a \`Z\`.
- \`0 <= k <= len(s)\`

## Para ir além

Testar todos os trechos de \`s\` funciona, mas custa pelo menos \`O(n²)\`. Consegue resolver com uma janela que só anda para a frente?`,
  functionName: 'character_replacement',
  params: [
    { name: 's', type: 'str' },
    { name: 'k', type: 'int' },
  ],
  returnType: 'int',
  starterCode: `def character_replacement(s: str, k: int) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Olhe para um trecho qualquer de `s` e pergunte: quantas trocas ele precisa para virar uma letra só? O mais barato é manter a letra que mais aparece no trecho e trocar todas as outras.',
    'Então um trecho serve quando `tamanho do trecho - quantidade da letra mais frequente nele <= k`. O problema vira: achar o trecho mais longo que cumpre essa condição.',
    'Use uma janela com a contagem de cada letra dentro dela. A ponta direita avança uma posição por vez; quando a condição deixa de valer, a ponta esquerda avança e a letra que saiu é descontada. A letra mais frequente da janela pode ser qualquer uma, não necessariamente a primeira da janela nem a mais frequente da string inteira.',
  ],
  solutionCode: `def character_replacement(s: str, k: int) -> int:
    count = {}
    left = 0
    top = 0
    for right, ch in enumerate(s):
        count[ch] = count.get(ch, 0) + 1
        top = max(top, count[ch])
        if right - left + 1 - top > k:
            count[s[left]] -= 1
            left += 1
    return len(s) - left
`,
  solutionExplanation: `Um trecho pode virar uma letra só com no máximo \`k\` trocas quando \`tamanho - quantidade da letra mais frequente <= k\`: mantemos a letra mais frequente e trocamos as demais. A resposta é o maior trecho que cumpre essa condição.

A janela \`s[left..right]\` guarda em \`count\` quantas vezes cada letra aparece nela. A cada passo \`right\` avança e a letra nova é contada. Se a janela passou a precisar de mais de \`k\` trocas, \`left\` avança uma posição e a letra que saiu é descontada: a janela anda sem mudar de tamanho. Se não, ela simplesmente cresceu.

Com isso a janela nunca encolhe, e o tamanho dela é sempre o do maior trecho válido encontrado até ali. No fim, esse tamanho é \`len(s) - left\`.

A variável \`top\` é a maior contagem que alguma letra já teve em alguma janela, e não é corrigida quando a janela anda. Isso basta: a janela só consegue crescer quando aparece uma contagem maior que todas as anteriores, e nesse momento \`top\` está exato. Um \`top\` desatualizado só mantém a janela do tamanho que ela já tinha, e esse tamanho foi atingido por uma janela de fato válida.

Tempo \`O(n)\`. Espaço \`O(1)\`: no máximo 26 contagens.`,
  examples: [
    { args: ['ABBAB', 1], expected: 4 },
    { args: ['XYZ', 0], expected: 1 },
    { args: ['AABCAA', 2], expected: 6 },
  ],
  battery: [
    { args: ['A', 0], expected: 1 },
    { args: ['A', 1], expected: 1 },
    { args: ['AB', 0], expected: 1 },
    { args: ['AB', 1], expected: 2 },
    { args: ['AB', 2], expected: 2 },
    { args: ['AAB', 0], expected: 2 },
    { args: ['ABACA', 0], expected: 1 },
    { args: ['BAAA', 1], expected: 4 },
    { args: ['AAAB', 1], expected: 4 },
    { args: ['AABAA', 1], expected: 5 },
    { args: ['ABCDE', 2], expected: 3 },
    { args: ['ABCDE', 5], expected: 5 },
    { args: ['AZAZAZABBBBB', 0], expected: 5 },
    { args: ['AZAZAZABBBBB', 1], expected: 6 },
    { args: ['AABBB', 1], expected: 4 },
    { args: ['ABBA', 2], expected: 4 },
    { args: ['ABABAB', 2], expected: 5 },
    { args: ['AABBBCC', 2], expected: 5 },
    { args: ['ABCABCABC', 3], expected: 5 },
    { args: ['BBBAAC', 1], expected: 4 },
    { args: ['CAABBB', 1], expected: 4 },
    { args: ['ABBBA', 0], expected: 3 },
    { args: ['AXXAYYYA', 2], expected: 5 },
    { args: ['QQQQQQ', 0], expected: 6 },
    { args: ['QQQQQQ', 6], expected: 6 },
    { args: ['ABCCBA', 1], expected: 3 },
    { args: ['ZYZYZZYYZ', 2], expected: 6 },
    { args: ['AAAABAAAACAAAA', 1], expected: 9 },
    { args: ['BACADAEAF', 3], expected: 7 },
    { args: ['ABCABCABCDD', 0], expected: 2 },
    { args: ['ABCDEFGHIJKLMNOPQRSTUVWXY'.repeat(3) + 'ZZ', 0], expected: 2 },
    { args: [TAKING_TURNS, 12_500], expected: longestAfterReplacements(TAKING_TURNS, 12_500) },
    { args: [WHOLE_ALPHABET, 20_000], expected: longestAfterReplacements(WHOLE_ALPHABET, 20_000) },
    { args: [THREE_LETTERS, 100], expected: longestAfterReplacements(THREE_LETTERS, 100) },
  ],
};
