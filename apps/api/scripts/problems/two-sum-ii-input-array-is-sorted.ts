import type { ProblemSeed } from './types';

// Largest allowed input: 10^5 increasing values. Every value leaves
// remainder 1 when divided by 3, except the ones at indices 49990 and 50010,
// which are multiples of 3. A sum of two values is a multiple of 3 only for
// that pair, so it is the only one that reaches the target.
const LARGE_FIRST = 49_990;
const LARGE_SECOND = 50_010;
const LARGE_NUMBERS = Array.from(
  { length: 100_000 },
  (_, i) => 3 * (i - 50_000) + (i === LARGE_FIRST || i === LARGE_SECOND ? 0 : 1),
);
const LARGE_TARGET = 3 * (LARGE_FIRST - 50_000) + 3 * (LARGE_SECOND - 50_000);

export const twoSumII: ProblemSeed = {
  slug: 'two-sum-ii-input-array-is-sorted',
  title: 'Two Sum II: Input Array Is Sorted',
  libraryItem: {
    title: 'LeetCode 167 — Two Sum II Input Array Is Sorted',
    url: 'https://leetcode.com/problems/two-sum-ii-input-array-is-sorted/',
  },
  statement: `Você recebe uma lista de inteiros \`numbers\`, já em ordem não decrescente, e um inteiro \`target\`. Dois elementos de \`numbers\`, em posições diferentes, somam exatamente \`target\`. Descubra as posições deles.

As posições são contadas a partir de 1: o primeiro elemento da lista está na posição 1, e não na 0.

Toda entrada tem exatamente uma resposta, e uma mesma posição não pode ser usada duas vezes.

Devolva uma lista com as duas posições em ordem crescente.

## Restrições

- \`2 <= len(numbers) <= 10^5\`
- \`-10^6 <= numbers[i] <= 10^6\`
- \`numbers\` está em ordem não decrescente e pode ter valores repetidos.
- \`-2 * 10^6 <= target <= 2 * 10^6\`
- Existe exatamente um par de posições válido.

## Para ir além

O dicionário usado no Two Sum resolve em \`O(n)\` de tempo, mas gasta \`O(n)\` de memória extra e ignora que a lista já vem ordenada. Consegue resolver com \`O(1)\` de memória extra?`,
  functionName: 'two_sum',
  params: [
    { name: 'numbers', type: 'list[int]' },
    { name: 'target', type: 'int' },
  ],
  returnType: 'list[int]',
  starterCode: `def two_sum(numbers: list[int], target: int) -> list[int]:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'A lista está ordenada: o menor valor está em uma ponta e o maior na outra. Comece olhando para a soma desses dois.',
    'Se a soma das duas pontas é maior que `target`, o maior valor não tem par possível: qualquer outro elemento somado com ele dá um resultado igual ou maior ainda. O raciocínio espelhado vale quando a soma é menor.',
    'Use dois índices, um em cada ponta. Soma menor que `target`: avance o da esquerda. Soma maior: recue o da direita. Soma igual: achou. Na hora de devolver, lembre que as posições começam em 1.',
  ],
  solutionCode: `def two_sum(numbers: list[int], target: int) -> list[int]:
    left, right = 0, len(numbers) - 1
    while left < right:
        total = numbers[left] + numbers[right]
        if total == target:
            return [left + 1, right + 1]
        if total < target:
            left += 1
        else:
            right -= 1
    return []
`,
  solutionExplanation: `Dois índices começam nas pontas da lista: \`left\` no menor valor e \`right\` no maior. Em cada passo olhamos a soma dos dois.

Se a soma é menor que \`target\`, o valor em \`left\` não tem par possível: ele já está somado com o maior valor disponível e ainda assim ficou abaixo do alvo. Podemos descartá-lo avançando \`left\`. Se a soma é maior, o raciocínio é o mesmo do outro lado: o valor em \`right\`, somado com o menor disponível, já passou do alvo, então \`right\` recua. Cada passo descarta um elemento que com certeza não faz parte da resposta, e por isso o par certo nunca é perdido.

Como \`left < right\` durante todo o laço, a mesma posição nunca é usada duas vezes, e a resposta já sai em ordem crescente. O \`+ 1\` converte os índices do Python para as posições contadas a partir de 1.

Tempo \`O(n)\`: a cada passo um dos índices anda. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[1, 4, 6, 9, 13], 15], expected: [3, 4] },
    { args: [[-8, -3, 0, 5], 2], expected: [2, 4] },
    { args: [[5, 5], 10], expected: [1, 2] },
  ],
  battery: [
    { args: [[1, 2], 3], expected: [1, 2] },
    { args: [[-1, 0], -1], expected: [1, 2] },
    { args: [[0, 0], 0], expected: [1, 2] },
    { args: [[1, 3, 3, 7], 6], expected: [2, 3] },
    { args: [[2, 3, 4], 6], expected: [1, 3] },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 19], expected: [9, 10] },
    { args: [[1, 2, 4, 8, 16, 32], 3], expected: [1, 2] },
    { args: [[1, 2, 4, 8, 16, 32], 33], expected: [1, 6] },
    { args: [[-10, -7, -3, 2, 9], -17], expected: [1, 2] },
    { args: [[-5, -2, 0, 3, 8], 1], expected: [2, 4] },
    { args: [[-1000000, 0, 1000000], 0], expected: [1, 3] },
    { args: [[1, 1, 1, 1, 5, 9], 14], expected: [5, 6] },
    { args: [[-4, -4, 1, 6, 11, 20], -8], expected: [1, 2] },
    { args: [LARGE_NUMBERS, LARGE_TARGET], expected: [LARGE_FIRST + 1, LARGE_SECOND + 1] },
  ],
};
