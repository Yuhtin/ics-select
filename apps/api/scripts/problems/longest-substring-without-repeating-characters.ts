import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function longestWithoutRepeats(s: string): number {
  const last = new Map<string, number>();
  let left = 0;
  let best = 0;
  for (let right = 0; right < s.length; right += 1) {
    const ch = s.charAt(right);
    const seenAt = last.get(ch);
    if (seenAt !== undefined && seenAt >= left) left = seenAt + 1;
    last.set(ch, right);
    best = Math.max(best, right - left + 1);
  }
  return best;
}

// 10^5 characters over 5000 different letters (U+4E00 onwards). The first
// half cycles through the first 3000 letters; the second half cycles through
// the last 3000. The longest stretch without repetition crosses the middle.
const letter = (k: number): string => String.fromCharCode(0x4e00 + k);
const WIDE_ALPHABET =
  Array.from({ length: 50_000 }, (_, i) => letter(i % 3_000)).join('') +
  Array.from({ length: 50_000 }, (_, i) => letter(2_000 + (i % 3_000))).join('');

// 10^5 scrambled characters from space to "~".
const SCRAMBLED = (() => {
  let seed = 20_240;
  return Array.from({ length: 100_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return String.fromCharCode(32 + (seed % 95));
  }).join('');
})();

export const longestSubstringWithoutRepeatingCharacters: ProblemSeed = {
  slug: 'longest-substring-without-repeating-characters',
  title: 'Longest Substring Without Repeating Characters',
  libraryItem: {
    title: 'LeetCode 3 — Longest Substring Without Repeating Characters',
    url: 'https://leetcode.com/problems/longest-substring-without-repeating-characters/',
  },
  statement: `Você recebe uma string \`s\`. Encontre o trecho mais longo de \`s\` em que nenhum caractere se repete e devolva o comprimento dele.

Um trecho é uma sequência de caracteres vizinhos em \`s\`, sem pular nenhum: em \`"banana"\`, \`"nan"\` é um trecho, mas \`"bnn"\` não é.

Dois caracteres só são iguais quando são exatamente o mesmo: \`a\`, \`A\` e \`ã\` são três caracteres diferentes. Espaços e símbolos contam como qualquer outro caractere.

Para a string vazia, a resposta é \`0\`.

## Restrições

- \`0 <= len(s) <= 10^5\`
- \`s\` pode ter qualquer caractere: letras de qualquer alfabeto, com ou sem acento, dígitos, espaços e símbolos.

## Para ir além

Recomeçar a busca a partir de cada posição funciona, mas custa \`O(n²)\` quando os trechos sem repetição são longos. Consegue resolver passando por cada caractere uma vez só?`,
  functionName: 'length_of_longest_substring',
  params: [{ name: 's', type: 'str' }],
  returnType: 'int',
  starterCode: `def length_of_longest_substring(s: str) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Pense em uma janela sobre a string: um trecho com começo e fim que você controla. Enquanto o caractere seguinte não está na janela, ela cresce para a direita.',
    'Quando o caractere seguinte já está na janela, não é preciso recomeçar do zero. Basta o começo da janela avançar até passar da ocorrência anterior desse caractere; o resto da janela continua valendo.',
    'Para achar essa ocorrência anterior sem percorrer a janela, guarde em um dicionário a última posição em que cada caractere apareceu. Cuidado com uma posição guardada que ficou antes do começo da janela: ela já não está na janela, e o começo nunca deve andar para trás.',
  ],
  solutionCode: `def length_of_longest_substring(s: str) -> int:
    last_seen = {}
    left = 0
    best = 0
    for right, ch in enumerate(s):
        if ch in last_seen and last_seen[ch] >= left:
            left = last_seen[ch] + 1
        last_seen[ch] = right
        best = max(best, right - left + 1)
    return best
`,
  solutionExplanation: `Mantemos uma janela \`s[left..right]\` que nunca tem caractere repetido. O índice \`right\` avança um caractere por vez, e \`last_seen\` guarda a última posição em que cada caractere apareceu.

Quando o caractere novo já apareceu em uma posição que está dentro da janela, ela deixaria de ser válida. O conserto é o menor possível: \`left\` salta para logo depois dessa ocorrência anterior. Tudo o que fica entre o novo \`left\` e \`right\` já era livre de repetição, então nada precisa ser refeito.

A condição \`last_seen[ch] >= left\` é o detalhe que mais derruba soluções. Uma ocorrência que ficou antes de \`left\` já saiu da janela e não é um conflito; sem essa condição, \`left\` voltaria para trás e a janela passaria a incluir caracteres repetidos.

Depois de cada passo a janela é o trecho mais longo sem repetição que termina em \`right\`, e a resposta é o maior comprimento visto.

Tempo \`O(n)\`: cada caractere é visitado uma vez, com operações de dicionário de custo constante. Espaço \`O(k)\`, em que \`k\` é o número de caracteres diferentes da string.`,
  examples: [
    { args: ['coração'], expected: 6 },
    { args: ['zzzz'], expected: 1 },
    { args: ['Ana e Ada'], expected: 5 },
  ],
  battery: [
    { args: [''], expected: 0 },
    { args: ['x'], expected: 1 },
    { args: ['xx'], expected: 1 },
    { args: ['xy'], expected: 2 },
    { args: [' '], expected: 1 },
    { args: ['deed'], expected: 2 },
    { args: ['abcdefg'], expected: 7 },
    { args: ['abcdecc'], expected: 5 },
    { args: ['ccabcde'], expected: 5 },
    { args: ['abcbdef'], expected: 5 },
    { args: ['xyzzyxw'], expected: 4 },
    { args: ['abccd'], expected: 3 },
    { args: ['aabaac'], expected: 2 },
    { args: ['abab'], expected: 2 },
    { args: ['aA'], expected: 2 },
    { args: ['AaBbAa'], expected: 4 },
    { args: ['a b'], expected: 3 },
    { args: ['a  b'], expected: 2 },
    { args: ['  a  '], expected: 2 },
    { args: ['um dois'], expected: 7 },
    { args: ['!?!?#'], expected: 3 },
    { args: ['1213141'], expected: 3 },
    { args: ['ação'], expected: 4 },
    { args: ['ññ'], expected: 1 },
    { args: ['áaàâã'], expected: 5 },
    { args: ['αβγα'], expected: 3 },
    { args: ['a😀b😀c'], expected: 3 },
    { args: ['abcabd'], expected: 4 },
    { args: ['abcdabcde'], expected: 5 },
    { args: ['aabcdd'], expected: 4 },
    { args: ['abcadefa'], expected: 6 },
    { args: ['abcdefghijklmnopqrstuvwxyzzyxwvutsrqponmlkjihgfedcba'], expected: 26 },
    { args: ['O rato roeu a roupa do rei de Roma.'], expected: 8 },
    { args: [WIDE_ALPHABET], expected: longestWithoutRepeats(WIDE_ALPHABET) },
    { args: [SCRAMBLED], expected: longestWithoutRepeats(SCRAMBLED) },
  ],
};
