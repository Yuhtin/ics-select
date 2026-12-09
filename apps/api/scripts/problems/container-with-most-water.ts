import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function maxArea(height: number[]): number {
  let left = 0;
  let right = height.length - 1;
  let best = 0;
  while (left < right) {
    const a = height[left] ?? 0;
    const b = height[right] ?? 0;
    best = Math.max(best, (right - left) * Math.min(a, b));
    if (a < b) left += 1;
    else right -= 1;
  }
  return best;
}

// 7 * 10^4 walls that rise slowly over the first 42000 positions and fall
// faster over the rest: almost every wall on the way up is taller than all
// the walls before it.
const PEAK = Array.from({ length: 70_000 }, (_, i) => (i < 42_000 ? Math.floor(i / 5) : Math.floor(((69_999 - i) * 3) / 10)));

// 5000 walls with scrambled heights below 10^4.
const SCRAMBLED = Array.from({ length: 5_000 }, (_, i) => (i * 7919) % 9_973);

export const containerWithMostWater: ProblemSeed = {
  slug: 'container-with-most-water',
  title: 'Container With Most Water',
  libraryItem: {
    title: 'LeetCode 11 — Container With Most Water',
    url: 'https://leetcode.com/problems/container-with-most-water/',
  },
  statement: `Cada posição \`i\` da lista \`height\` é uma parede vertical de altura \`height[i]\`, erguida no ponto \`i\` de uma linha reta. Paredes vizinhas ficam a 1 unidade de distância uma da outra.

Escolha duas paredes para formar um reservatório. A água fica entre elas e sobe até a altura da mais baixa das duas; as paredes que estão no meio não interferem. A quantidade de água guardada pelas paredes \`i\` e \`j\`, com \`i < j\`, é \`(j - i) * min(height[i], height[j])\`.

Devolva a maior quantidade de água que um par de paredes consegue guardar.

## Restrições

- \`2 <= len(height) <= 10^5\`
- \`0 <= height[i] <= 10^4\`

## Para ir além

Testar todos os pares de paredes funciona, mas custa \`O(n²)\`. Consegue resolver olhando cada parede no máximo uma vez?`,
  functionName: 'max_area',
  params: [{ name: 'height', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def max_area(height: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'A quantidade de água depende de duas coisas que puxam em sentidos opostos: a distância entre as paredes e a altura da mais baixa. Comece pelo par com a maior distância possível: as duas pontas.',
    'A partir das pontas, qualquer outro par é mais estreito. Para compensar a largura perdida, a altura da parede mais baixa precisa aumentar.',
    'Das duas paredes do par atual, qual vale a pena trocar? Se você mantiver a mais baixa e mover a mais alta, a largura diminui e a altura que limita a água não tem como aumentar.',
  ],
  solutionCode: `def max_area(height: list[int]) -> int:
    left, right = 0, len(height) - 1
    best = 0
    while left < right:
        area = (right - left) * min(height[left], height[right])
        best = max(best, area)
        if height[left] < height[right]:
            left += 1
        else:
            right -= 1
    return best
`,
  solutionExplanation: `Dois índices começam nas pontas, o par mais largo que existe, e andam em direção ao meio. Em cada passo calculamos a água do par atual e ficamos com o maior valor visto.

A questão é qual índice mover. A parede mais baixa do par é a que limita a água. Qualquer par que mantenha essa parede e troque a outra por uma mais para dentro é mais estreito e continua limitado, no máximo, pela mesma altura: nenhum deles supera o par atual. Então todos os pares que usam a parede mais baixa podem ser descartados de uma vez, e é o índice dela que anda. Quando as duas têm a mesma altura, tanto faz qual mover.

Como cada passo descarta uma parede, o laço termina depois de \`n - 1\` passos sem deixar de fora nenhum par que pudesse ser o melhor.

Tempo \`O(n)\`. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[3, 9, 4, 8, 2]], expected: 16 },
    { args: [[5, 5]], expected: 5 },
    { args: [[6, 1, 1, 1, 6]], expected: 24 },
  ],
  battery: [
    { args: [[1, 1]], expected: 1 },
    { args: [[0, 0]], expected: 0 },
    { args: [[0, 7]], expected: 0 },
    { args: [[4, 9]], expected: 4 },
    { args: [[1, 2, 3, 4, 5]], expected: 6 },
    { args: [[5, 4, 3, 2, 1]], expected: 6 },
    { args: [[7, 7, 7, 7]], expected: 21 },
    { args: [[1, 100, 100, 1]], expected: 100 },
    { args: [[10, 1, 1, 1, 1, 1, 1, 2]], expected: 14 },
    { args: [[2, 10, 1, 1, 1, 1, 10, 2]], expected: 50 },
    { args: [[1, 3, 2, 5, 25, 24, 5]], expected: 24 },
    { args: [[0, 0, 5, 0, 0]], expected: 0 },
    { args: [PEAK], expected: maxArea(PEAK) },
    { args: [SCRAMBLED], expected: maxArea(SCRAMBLED) },
  ],
};
