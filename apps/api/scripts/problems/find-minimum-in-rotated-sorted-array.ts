import type { ProblemSeed } from './types';

// `values` with its first `count` items moved to the end.
const rotated = (values: number[], count: number): number[] => [...values.slice(count), ...values.slice(0, count)];

// 10^4 values in ascending order with uneven gaps, from -10^5 up.
const UNEVEN: number[] = Array.from({ length: 10_000 }, (_, i) => 20 * i - 100_000 + ((i * 7) % 13));

// 3000 values in ascending order, from -4500 up.
const THREES: number[] = Array.from({ length: 3_000 }, (_, i) => 3 * i - 4_500);

export const findMinimumInRotatedSortedArray: ProblemSeed = {
  slug: 'find-minimum-in-rotated-sorted-array',
  title: 'Find Minimum in Rotated Sorted Array',
  libraryItem: {
    title: 'LeetCode 153 — Find Minimum In Rotated Sorted Array',
    url: 'https://leetcode.com/problems/find-minimum-in-rotated-sorted-array/',
  },
  statement: `Uma lista de inteiros todos diferentes estava em ordem crescente. Depois alguém cortou a lista em um ponto e trocou as duas partes de lugar: o bloco do começo foi parar no fim, sem mudar a ordem dentro de cada bloco. Por exemplo, \`[4, 9, 15, 22, 30]\` cortada depois do \`9\` vira \`[15, 22, 30, 4, 9]\`.

Você recebe a lista \`nums\` já depois dessa troca, sem saber onde foi o corte. O corte também pode não ter acontecido: nesse caso \`nums\` continua em ordem crescente.

Devolva o menor número de \`nums\`.

## Restrições

- \`1 <= len(nums) <= 10^4\`
- \`-10^5 <= nums[i] <= 10^5\`
- Todos os valores de \`nums\` são diferentes.
- \`nums\` é uma lista crescente que passou por no máximo um corte como o descrito.

## Para ir além

Percorrer a lista inteira encontra o menor em \`O(n)\`. A lista é formada por dois trechos crescentes: dá para decidir, olhando um elemento só, em qual dos trechos ele está, e com isso chegar a \`O(log n)\`.`,
  functionName: 'find_min',
  params: [{ name: 'nums', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def find_min(nums: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Depois do corte, a lista é formada por dois trechos crescentes, e todo número do primeiro trecho é maior que todo número do segundo. O menor número é o primeiro elemento do segundo trecho.',
    'Compare um elemento qualquer com o último da lista. Se ele é maior que o último, está no primeiro trecho, e o menor está à direita dele. Se não é, está no segundo trecho: o menor é ele mesmo ou está à esquerda.',
    'Isso permite uma busca binária sobre a posição do menor. Atenção a um detalhe: quando o elemento do meio pode ser a resposta, ele precisa continuar no trecho em que você ainda procura.',
  ],
  solutionCode: `def find_min(nums: list[int]) -> int:
    low, high = 0, len(nums) - 1
    while low < high:
        middle = (low + high) // 2
        if nums[middle] > nums[high]:
            low = middle + 1
        else:
            high = middle
    return nums[low]
`,
  solutionExplanation: `Os índices \`low\` e \`high\` delimitam um trecho que sempre contém o menor número. No começo, é a lista inteira.

A cada passo a solução compara o elemento do meio com o da ponta direita do trecho. Se \`nums[middle] > nums[high]\`, há uma queda em algum ponto entre \`middle\` e \`high\`, porque em um trecho crescente o meio nunca seria maior que a ponta. O menor número vem logo depois dessa queda, então está à direita de \`middle\`, e \`middle\` com certeza não é ele: o trecho passa a começar em \`middle + 1\`.

No caso contrário, de \`middle\` até \`high\` a lista é crescente, e o menor desse pedaço é o próprio \`nums[middle]\`. O menor da lista é ele ou está à esquerda; por isso o trecho passa a terminar em \`middle\`, sem descartá-lo.

Como a divisão arredonda para baixo, \`middle\` é sempre menor que \`high\` enquanto \`low < high\`. Os dois ramos encolhem o trecho, e o laço termina com um elemento só, que é a resposta.

Comparar com a ponta direita, e não com a esquerda, é o que faz a lista sem corte funcionar sem tratamento especial: nela o meio nunca é maior que a ponta direita, e o trecho encolhe para a esquerda até o índice \`0\`.

Tempo \`O(log n)\`: o trecho cai pela metade a cada passo. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[15, 22, 30, 4, 9]], expected: 4 },
    { args: [[6, 7, 8, 9]], expected: 6 },
    { args: [[2, -5, -1]], expected: -5 },
  ],
  battery: [
    { args: [[5]], expected: 5 },
    { args: [[-5]], expected: -5 },
    { args: [[0]], expected: 0 },
    { args: [[3, 9]], expected: 3 },
    { args: [[9, 3]], expected: 3 },
    { args: [[-9, -3]], expected: -9 },
    { args: [[-3, -9]], expected: -9 },
    { args: [[1, 2, 3]], expected: 1 },
    { args: [[2, 3, 1]], expected: 1 },
    { args: [[3, 1, 2]], expected: 1 },
    { args: [[-1, 0, 1]], expected: -1 },
    { args: [[0, 1, -1]], expected: -1 },
    { args: [[1, -1, 0]], expected: -1 },
    { args: [[1, 2, 3, 4]], expected: 1 },
    { args: [[2, 3, 4, 1]], expected: 1 },
    { args: [[3, 4, 1, 2]], expected: 1 },
    { args: [[4, 1, 2, 3]], expected: 1 },
    { args: [[10, 20, 30, 40, 50]], expected: 10 },
    { args: [[20, 30, 40, 50, 10]], expected: 10 },
    { args: [[30, 40, 50, 10, 20]], expected: 10 },
    { args: [[40, 50, 10, 20, 30]], expected: 10 },
    { args: [[50, 10, 20, 30, 40]], expected: 10 },
    { args: [[-8, -5, -2, 4, 7, 11]], expected: -8 },
    { args: [[-5, -2, 4, 7, 11, -8]], expected: -8 },
    { args: [[-2, 4, 7, 11, -8, -5]], expected: -8 },
    { args: [[4, 7, 11, -8, -5, -2]], expected: -8 },
    { args: [[7, 11, -8, -5, -2, 4]], expected: -8 },
    { args: [[11, -8, -5, -2, 4, 7]], expected: -8 },
    { args: [[3, 4, 5, 6, 7, 8, 9]], expected: 3 },
    { args: [[4, 5, 6, 7, 8, 9, 3]], expected: 3 },
    { args: [[5, 6, 7, 8, 9, 3, 4]], expected: 3 },
    { args: [[6, 7, 8, 9, 3, 4, 5]], expected: 3 },
    { args: [[7, 8, 9, 3, 4, 5, 6]], expected: 3 },
    { args: [[8, 9, 3, 4, 5, 6, 7]], expected: 3 },
    { args: [[9, 3, 4, 5, 6, 7, 8]], expected: 3 },
    { args: [[6000, 7000, 8000]], expected: 6000 },
    { args: [[8000, 6000, 7000]], expected: 6000 },
    { args: [[7000, 8000, 6000]], expected: 6000 },
    { args: [[5001, 5002]], expected: 5001 },
    { args: [[5002, 5001]], expected: 5001 },
    { args: [[-100000, 100000]], expected: -100000 },
    { args: [[100000, -100000]], expected: -100000 },
    { args: [[100000]], expected: 100000 },
    { args: [[-100000]], expected: -100000 },
    { args: [[9, 10, 11, 8]], expected: 8 },
    { args: [[10, 100, 9]], expected: 9 },
    { args: [[100, 9, 10]], expected: 9 },
    { args: [[-10, -9, -100]], expected: -100 },
    { args: [[8, 9, 10, 2]], expected: 2 },
    { args: [[-2, 1, -3]], expected: -3 },
    { args: [[1, 2, -3]], expected: -3 },
    { args: [[2, 3, 4, 5, 6, 7, 8, 9, 10, 1]], expected: 1 },
    { args: [[10, 1, 2, 3, 4, 5, 6, 7, 8, 9]], expected: 1 },
    { args: [[4, 5, 6, 7, 8, 9, 10, 11, 1, 2, 3]], expected: 1 },
    { args: [[9, 10, 11, 1, 2, 3, 4, 5, 6, 7, 8]], expected: 1 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]], expected: 1 },
    { args: [[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]], expected: 1 },
    { args: [[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1]], expected: 1 },
    { args: [[50, 60, 70, 80, 90, -40, -30, -20, -10, 0, 10, 20, 30, 40]], expected: -40 },
    { args: [[7, 0, 6]], expected: 0 },
    { args: [[2, 0, 1]], expected: 0 },
    { args: [[5, 9, 0, 3]], expected: 0 },
    { args: [[-1, 0, 4, -3]], expected: -3 },
    { args: [[0, 2, -5]], expected: -5 },
    { args: [[0, 3, 8, 12]], expected: 0 },
    { args: [[4, 0]], expected: 0 },
    { args: [[0, 4]], expected: 0 },
    { args: [[6, 8, 0, 1, 2, 4, 5]], expected: 0 },
    { args: [[0, -4, -2]], expected: -4 },
    { args: [[3, 5, -2, 0, 1]], expected: -2 },
    { args: [THREES], expected: -4_500 },
    { args: [rotated(THREES, 1)], expected: -4_500 },
    { args: [rotated(THREES, 2_999)], expected: -4_500 },
    { args: [rotated(THREES, 1_217)], expected: -4_500 },
    { args: [UNEVEN], expected: -100_000 },
    { args: [rotated(UNEVEN, 1)], expected: -100_000 },
    { args: [rotated(UNEVEN, 6_180)], expected: -100_000 },
  ],
};
