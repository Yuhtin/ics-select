import type { ProblemSeed } from './types';

// Reference used to derive the expected output of the generated cases: sort
// the distinct values and measure the longest stretch that grows by one.
function longestConsecutive(nums: number[]): number {
  const values = [...new Set(nums)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  values.forEach((value, i) => {
    run = i > 0 && value === (values[i - 1] ?? 0) + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

// The 7 * 10^4 integers from -35000 to 34999, each once, in scrambled order
// (7919 has no factor in common with 70000). One single sequence with all of
// them.
const ONE_LONG_RUN = Array.from({ length: 70_000 }, (_, i) => ((i * 7919) % 70_000) - 35_000);

// 5000 values in scrambled order, in 500 groups of ten. Group `g` holds a
// sequence of 1 to 9 values starting at 20 * g, so sequences of different
// groups never touch, and every group repeats some of its values.
const MANY_SHORT_RUNS = Array.from({ length: 5_000 }, (_, i) => {
  const position = (i * 7919) % 5_000;
  const group = Math.floor(position / 10);
  return 20 * group + ((position % 10) % ((group % 9) + 1)) - 5_000;
});

export const longestConsecutiveSequence: ProblemSeed = {
  slug: 'longest-consecutive-sequence',
  title: 'Longest Consecutive Sequence',
  libraryItem: {
    title: 'LeetCode 128 — Longest Consecutive Sequence',
    url: 'https://leetcode.com/problems/longest-consecutive-sequence/',
  },
  statement: `Você recebe uma lista de inteiros \`nums\`, sem nenhuma ordem garantida. Uma sequência consecutiva é um grupo de valores em que cada um é o anterior mais 1, como \`4, 5, 6, 7\`. Descubra o tamanho da maior sequência consecutiva que dá para montar com os valores de \`nums\`.

Só importa quais valores existem na lista: eles não precisam estar lado a lado nem em ordem. Um valor repetido conta uma única vez.

Devolva o tamanho da maior sequência. Para a lista vazia, devolva \`0\`.

## Restrições

- \`0 <= len(nums) <= 10^5\`
- \`-10^9 <= nums[i] <= 10^9\`

## Para ir além

Ordenar a lista e medir os trechos que crescem de 1 em 1 resolve em \`O(n log n)\`. Consegue resolver em tempo \`O(n)\`?`,
  functionName: 'longest_consecutive',
  params: [{ name: 'nums', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def longest_consecutive(nums: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'A posição dos valores na lista não importa, só a presença deles. Com um conjunto (`set`) dá para perguntar "o valor `x` existe?" em tempo constante.',
    'A partir de um valor `x`, você pode ir perguntando por `x + 1`, `x + 2`, ... até faltar um. Mas fazer isso a partir de todo valor repete muito trabalho: em uma sequência longa, cada elemento percorreria de novo o resto dela. Uma sequência pode ter até 10^5 valores, então conte com um laço, não com recursão.',
    'Só vale a pena começar a contar em um valor que é o início de uma sequência. Como saber disso com uma única consulta ao conjunto? Pense no que não pode existir logo antes de um início.',
  ],
  solutionCode: `def longest_consecutive(nums: list[int]) -> int:
    values = set(nums)
    best = 0
    for value in values:
        if value - 1 in values:
            continue
        end = value
        while end + 1 in values:
            end += 1
        best = max(best, end - value + 1)
    return best
`,
  solutionExplanation: `Colocamos os valores em um conjunto, o que elimina as repetições e permite perguntar em tempo constante se um valor existe.

Um valor \`value\` é o início de uma sequência exatamente quando \`value - 1\` não está no conjunto. Só a partir desses inícios andamos para a frente, perguntando por \`end + 1\` até faltar um valor, e medimos o tamanho do trecho percorrido. Os valores que estão no meio de uma sequência são pulados na hora.

É esse filtro que garante o tempo linear: cada valor é visitado pelo laço interno uma única vez, a partir do início da sequência a que pertence. Sem o filtro, uma sequência de tamanho \`k\` seria percorrida a partir de cada um dos seus elementos, com custo \`O(k²)\`.

Tempo \`O(n)\` em média. Espaço \`O(n)\` para o conjunto.`,
  examples: [
    { args: [[12, 3, 13, 5, 11, 4, 14]], expected: 4 },
    { args: [[0, -1, 7, -2, 1, 7, 2]], expected: 5 },
    { args: [[5, 5, 5]], expected: 1 },
  ],
  battery: [
    { args: [[]], expected: 0 },
    { args: [[42]], expected: 1 },
    { args: [[2, 1]], expected: 2 },
    { args: [[1, 3, 5, 7]], expected: 1 },
    { args: [[1, 2, 2, 3]], expected: 3 },
    { args: [[0, 0, 0, 0]], expected: 1 },
    { args: [[5, 4, 3, 2, 1]], expected: 5 },
    { args: [[1, 2, 9, 3]], expected: 3 },
    { args: [[-3, -1, 0, -2, 1]], expected: 5 },
    { args: [[1, 2, 3, 10, 11, 12, 13]], expected: 4 },
    { args: [[1000000000, 999999999, -1000000000]], expected: 2 },
    { args: [[6, 1, 9, 3, 2, 8, 5, 4, 12]], expected: 6 },
    { args: [ONE_LONG_RUN], expected: longestConsecutive(ONE_LONG_RUN) },
    { args: [MANY_SHORT_RUNS], expected: longestConsecutive(MANY_SHORT_RUNS) },
  ],
};
