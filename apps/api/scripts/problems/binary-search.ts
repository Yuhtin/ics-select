import type { ProblemSeed } from './types';

// 12000 values in ascending order with uneven gaps, from -10^5 up.
const UNEVEN: number[] = Array.from({ length: 12_000 }, (_, i) => 16 * i - 100_000 + ((i * 7) % 13));

// 300 multiples of three, starting at -300.
const THREES: number[] = Array.from({ length: 300 }, (_, i) => 3 * i - 300);

// 4096 odd numbers, starting at 1.
const ODDS: number[] = Array.from({ length: 4_096 }, (_, i) => 2 * i + 1);

export const binarySearch: ProblemSeed = {
  slug: 'binary-search',
  title: 'Binary Search',
  libraryItem: { title: 'LeetCode 704 — Binary Search', url: 'https://leetcode.com/problems/binary-search/' },
  statement: `A lista \`nums\` tem números inteiros em ordem crescente, todos diferentes entre si. Você também recebe um número \`target\`.

Devolva o índice em que \`target\` está em \`nums\`, contando a partir de \`0\`. Se \`target\` não está na lista, devolva \`-1\`.

Em \`[-4, 0, 3, 8, 15]\`, o número \`8\` está no índice \`3\`. O número \`5\` não aparece, então a resposta para ele é \`-1\`.

## Restrições

- \`1 <= len(nums) <= 12000\`
- \`-10^5 <= nums[i] <= 10^5\`
- \`-10^5 <= target <= 10^5\`
- \`nums\` está em ordem estritamente crescente.

## Para ir além

Olhar os números um por um resolve em \`O(n)\`. A lista já vem ordenada: use isso para descartar metade do que falta a cada comparação e chegar a \`O(log n)\`.`,
  functionName: 'search',
  params: [
    { name: 'nums', type: 'list[int]' },
    { name: 'target', type: 'int' },
  ],
  returnType: 'int',
  starterCode: `def search(nums: list[int], target: int) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Olhe o número do meio da lista. Se ele é menor que \`target\`, tudo à esquerda dele também é, porque a lista está ordenada. O que isso permite descartar?',
    'Mantenha dois índices que delimitam o trecho onde \`target\` ainda pode estar. A cada passo, compare \`target\` com o elemento do meio do trecho e fique só com a metade que ainda pode contê-lo.',
    'Cuidado com as bordas: depois de olhar o meio, ele não precisa continuar no trecho. E o laço tem de rodar também quando o trecho tem um elemento só; quando o trecho fica vazio, \`target\` não está na lista.',
  ],
  solutionCode: `def search(nums: list[int], target: int) -> int:
    low, high = 0, len(nums) - 1
    while low <= high:
        middle = (low + high) // 2
        if nums[middle] == target:
            return middle
        if nums[middle] < target:
            low = middle + 1
        else:
            high = middle - 1
    return -1
`,
  solutionExplanation: `Os índices \`low\` e \`high\` delimitam o trecho da lista em que \`target\` ainda pode estar, com as duas pontas incluídas. No começo, é a lista inteira.

A cada passo a solução olha o elemento do meio do trecho. Se ele é \`target\`, o índice dele é a resposta. Se é menor, \`target\` só pode estar à direita, porque tudo à esquerda do meio é menor ainda; o trecho passa a começar em \`middle + 1\`. Se é maior, o trecho passa a terminar em \`middle - 1\`.

O meio já foi comparado, por isso fica fora do trecho novo nos dois casos. Isso garante que o trecho encolhe a cada passo e o laço termina.

A condição do laço é \`low <= high\`: com \`low == high\` o trecho ainda tem um elemento, que precisa ser comparado. Quando \`low\` passa de \`high\`, o trecho está vazio e \`target\` não está na lista.

Tempo \`O(log n)\`: o trecho cai para menos da metade a cada passo, então uma lista de 12 mil elementos precisa de no máximo 14 comparações. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[-4, 0, 3, 8, 15], 8], expected: 3 },
    { args: [[2, 5, 7, 11], 6], expected: -1 },
    { args: [[10, 20, 30, 40, 50, 60], 10], expected: 0 },
  ],
  battery: [
    { args: [[5], 5], expected: 0 },
    { args: [[5], 4], expected: -1 },
    { args: [[5], 6], expected: -1 },
    { args: [[-5], -5], expected: 0 },
    { args: [[-5], 5], expected: -1 },
    { args: [[0], 0], expected: 0 },
    { args: [[0], -1], expected: -1 },
    { args: [[3, 9], 3], expected: 0 },
    { args: [[3, 9], 9], expected: 1 },
    { args: [[3, 9], 2], expected: -1 },
    { args: [[3, 9], 6], expected: -1 },
    { args: [[3, 9], 10], expected: -1 },
    { args: [[-9, -3], -9], expected: 0 },
    { args: [[-9, -3], -3], expected: 1 },
    { args: [[-9, -3], 3], expected: -1 },
    { args: [[-9, -3], -6], expected: -1 },
    { args: [[1, 2, 3], 1], expected: 0 },
    { args: [[1, 2, 3], 2], expected: 1 },
    { args: [[1, 2, 3], 3], expected: 2 },
    { args: [[1, 2, 3], 0], expected: -1 },
    { args: [[1, 2, 3], 4], expected: -1 },
    { args: [[1, 3, 5], 2], expected: -1 },
    { args: [[1, 3, 5], 4], expected: -1 },
    { args: [[2, 4, 6, 8], 2], expected: 0 },
    { args: [[2, 4, 6, 8], 4], expected: 1 },
    { args: [[2, 4, 6, 8], 6], expected: 2 },
    { args: [[2, 4, 6, 8], 8], expected: 3 },
    { args: [[2, 4, 6, 8], 5], expected: -1 },
    { args: [[2, 4, 6, 8], 1], expected: -1 },
    { args: [[2, 4, 6, 8], 9], expected: -1 },
    { args: [[-7, -2, 0, 4, 9], -7], expected: 0 },
    { args: [[-7, -2, 0, 4, 9], 9], expected: 4 },
    { args: [[-7, -2, 0, 4, 9], 0], expected: 2 },
    { args: [[-7, -2, 0, 4, 9], -2], expected: 1 },
    { args: [[-7, -2, 0, 4, 9], 4], expected: 3 },
    { args: [[-7, -2, 0, 4, 9], 2], expected: -1 },
    { args: [[-7, -2, 0, 4, 9], 7], expected: -1 },
    { args: [[-7, -2, 0, 4, 9], -4], expected: -1 },
    { args: [[-3, -2, 2, 3], 2], expected: 2 },
    { args: [[-3, -2, 2, 3], -2], expected: 1 },
    { args: [[-3, 1, 2], 3], expected: -1 },
    { args: [[-2, 1, 3], 2], expected: -1 },
    { args: [[4, 5, 6, 7, 8, 9], 9], expected: 5 },
    { args: [[4, 5, 6, 7, 8, 9], 4], expected: 0 },
    { args: [[4, 5, 6, 7, 8, 9], 7], expected: 3 },
    { args: [[4, 5, 7, 8, 9], 6], expected: -1 },
    { args: [[8, 9, 10, 11], 9], expected: 1 },
    { args: [[8, 9, 10, 11], 10], expected: 2 },
    { args: [[9, 10, 100], 10], expected: 1 },
    { args: [[9, 10, 100], 100], expected: 2 },
    { args: [[2, 10, 33, 100], 33], expected: 2 },
    { args: [[-10, -9, -1], -9], expected: 1 },
    { args: [[-100000, 100000], 100000], expected: 1 },
    { args: [[-100000, 100000], -100000], expected: 0 },
    { args: [[-100000, 100000], 0], expected: -1 },
    { args: [[-100000], 100000], expected: -1 },
    { args: [[100000], -100000], expected: -1 },
    { args: [[1, 2, 4, 8, 16, 32, 64], 64], expected: 6 },
    { args: [[1, 2, 4, 8, 16, 32, 64], 1], expected: 0 },
    { args: [[1, 2, 4, 8, 16, 32, 64], 16], expected: 4 },
    { args: [[1, 2, 4, 8, 16, 32, 64], 3], expected: -1 },
    { args: [[1, 2, 4, 8, 16, 32, 64, 128], 128], expected: 7 },
    { args: [[1, 2, 4, 8, 16, 32, 64, 128], 100], expected: -1 },
    { args: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 9], expected: 9 },
    { args: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 0], expected: 0 },
    { args: [[0, 1, 2, 3, 4, 5, 6, 7, 8], 7], expected: 7 },
    { args: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 6], expected: 6 },
    { args: [[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], 15], expected: 5 },
    { args: [[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20], 19], expected: 9 },
    { args: [[1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144, 169], 144], expected: 11 },
    { args: [[1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144, 169], 169], expected: 12 },
    { args: [[1, 4, 9, 16, 25, 36, 49, 64, 81, 100, 121, 144, 169], 50], expected: -1 },
    { args: [[-3, 0], 0], expected: 1 },
    { args: [[0, 5], 0], expected: 0 },
    { args: [[-2, -1, 0], 0], expected: 2 },
    { args: [[0, 5], 5], expected: 1 },
    { args: [[-4, 0, 6, 9], 0], expected: 1 },
    { args: [[-4, 0, 6, 9], -4], expected: 0 },
    { args: [[0, 1, 2, 3, 4], 0], expected: 0 },
    { args: [[-8, -5, 0], -8], expected: 0 },
    { args: [THREES, 597], expected: 299 },
    { args: [THREES, -300], expected: 0 },
    { args: [THREES, 333], expected: 211 },
    { args: [THREES, 334], expected: -1 },
    { args: [THREES, 600], expected: -1 },
    { args: [THREES, -301], expected: -1 },
    { args: [ODDS, 8_191], expected: 4_095 },
    { args: [ODDS, 1], expected: 0 },
    { args: [ODDS, 4_097], expected: 2_048 },
    { args: [ODDS, 4_096], expected: -1 },
    { args: [UNEVEN, UNEVEN[11_999] ?? 0], expected: 11_999 },
    { args: [UNEVEN, UNEVEN[6_180] ?? 0], expected: 6_180 },
    { args: [UNEVEN, 15], expected: -1 },
  ],
};
