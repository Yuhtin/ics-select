import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function largestRectangle(heights: number[]): number {
  let best = 0;
  // Open rectangles as [start, height], with strictly increasing heights.
  const open: [number, number][] = [];
  [...heights, 0].forEach((h, i) => {
    let start = i;
    for (;;) {
      const top = open[open.length - 1];
      if (top === undefined || top[1] < h) break;
      open.pop();
      start = top[0];
      best = Math.max(best, top[1] * (i - start));
    }
    open.push([start, h]);
  });
  return best;
}

// 6 * 10^4 bars going up in steps of two bars, from height 1 to 3 * 10^4.
const STAIRS_UP: number[] = Array.from({ length: 60_000 }, (_, i) => 1 + Math.floor(i / 2));

// 3 * 10^4 bars going down in long steps, from height 99 to 0.
const STAIRS_DOWN: number[] = Array.from({ length: 30_000 }, (_, i) => 99 - Math.floor(i / 300));

// 3000 bars with scrambled heights from 0 to 10^5.
const SCRAMBLED: number[] = (() => {
  let seed = 84;
  return Array.from({ length: 3_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % 100_001;
  });
})();

// 2200 bars of the greatest height.
const WALL: number[] = Array.from({ length: 2_200 }, () => 1_000_000);

export const largestRectangleInHistogram: ProblemSeed = {
  slug: 'largest-rectangle-in-histogram',
  title: 'Largest Rectangle in Histogram',
  libraryItem: {
    title: 'LeetCode 84 — Largest Rectangle In Histogram',
    url: 'https://leetcode.com/problems/largest-rectangle-in-histogram/',
  },
  statement: `Um gráfico de barras tem as barras coladas umas nas outras, todas com largura 1 e apoiadas na mesma linha de base. A lista \`heights\` traz a altura de cada barra, da esquerda para a direita. Uma barra pode ter altura \`0\`.

Você quer desenhar um retângulo que fique inteiro dentro da área coberta pelas barras, com a base sobre a linha de base. Um retângulo assim ocupa algumas barras vizinhas, e a altura dele não pode passar da barra mais baixa entre as que ocupa.

Devolva a maior área que um retângulo desses pode ter.

Em \`[3, 5, 4, 1, 2]\`, o melhor retângulo ocupa as três primeiras barras com altura 3, e a área é 9. Usar só as barras de altura 5 e 4 daria altura 4 e área 8.

## Restrições

- \`1 <= len(heights) <= 6 * 10^4\`
- \`0 <= heights[i] <= 10^6\`

## Para ir além

Testar todo par de barra inicial e barra final custa \`O(n²)\`. Existe uma solução \`O(n)\` que olha para cada barra e pergunta até onde um retângulo com a altura dela consegue se estender para cada lado.

Os testes incluem listas longas em que as alturas sobem como uma escada. Nelas, uma função recursiva que faz uma chamada dentro da outra para cada barra passa do limite de profundidade do Python; prefira uma solução com laços.`,
  functionName: 'largest_rectangle_area',
  params: [{ name: 'heights', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def largest_rectangle_area(heights: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'O melhor retângulo tem a altura de alguma barra: se fosse mais baixo que todas as barras que ocupa, daria para aumentá-lo. Então basta descobrir, para cada barra, a maior largura de um retângulo com exatamente a altura dela.',
    'Um retângulo com a altura da barra \`i\` se estende para cada lado até encontrar a primeira barra mais baixa que ela. O problema vira: para cada barra, onde está a barra mais baixa mais próxima de cada lado?',
    'Percorra as barras da esquerda para a direita guardando em uma pilha os retângulos que ainda podem crescer, em ordem crescente de altura. Uma barra mais baixa que o topo encerra esse retângulo: nesse momento você sabe onde ele começou e onde termina.',
    'Quando um retângulo mais alto é encerrado por uma barra mais baixa, o retângulo da barra nova pode começar onde o encerrado começava: todas as barras dali para cá são pelo menos tão altas quanto ela.',
  ],
  solutionCode: `def largest_rectangle_area(heights: list[int]) -> int:
    best = 0
    open_rectangles = []
    for i, height in enumerate(heights + [0]):
        start = i
        while open_rectangles and open_rectangles[-1][1] >= height:
            start, open_height = open_rectangles.pop()
            best = max(best, open_height * (i - start))
        open_rectangles.append((start, height))
    return best
`,
  solutionExplanation: `O melhor retângulo tem a altura de alguma barra e vai, para cada lado, até a primeira barra mais baixa que ela. A solução calcula essa largura para todas as barras em uma passada.

A pilha \`open_rectangles\` guarda pares \`(start, altura)\`: retângulos que começam na posição \`start\` e ainda podem crescer para a direita, porque nenhuma barra mais baixa que eles apareceu. As alturas na pilha são estritamente crescentes do fundo para o topo.

Quando chega a barra \`i\`, todo retângulo da pilha com altura maior ou igual à dela não cresce mais como está: ele termina na posição \`i - 1\`, tem largura \`i - start\`, e a área é comparada com a melhor. O retângulo da barra \`i\` herda o \`start\` do último que foi retirado, porque todas as barras de lá até \`i\` são pelo menos tão altas quanto ela. Se nada foi retirado, ele começa em \`i\`.

Retirar também os retângulos de altura igual é o que mantém a pilha estritamente crescente. Nada se perde: o retângulo novo tem a mesma altura, o mesmo começo e ainda pode crescer.

O \`0\` acrescentado ao fim da lista funciona como uma barra a mais que encerra todos os retângulos ainda abertos, já que nenhuma altura é menor que zero. Sem ele, seria preciso esvaziar a pilha em um laço separado depois da passada. A lista recebida não é alterada: \`heights + [0]\` cria uma lista nova.

Tempo \`O(n)\`: cada barra entra na pilha uma vez e sai uma vez. Espaço \`O(n)\` para a pilha, no pior caso em que as alturas só crescem.`,
  examples: [
    { args: [[3, 5, 4, 1, 2]], expected: 9 },
    { args: [[2, 0, 2, 2]], expected: 4 },
    { args: [[6, 2, 2, 3]], expected: 8 },
  ],
  battery: [
    { args: [[0]], expected: 0 },
    { args: [[7]], expected: 7 },
    { args: [[100000]], expected: 100000 },
    { args: [[0, 0]], expected: 0 },
    { args: [[4, 4]], expected: 8 },
    { args: [[4, 9]], expected: 9 },
    { args: [[9, 4]], expected: 9 },
    { args: [[1, 9]], expected: 9 },
    { args: [[9, 1]], expected: 9 },
    { args: [[0, 5]], expected: 5 },
    { args: [[5, 0]], expected: 5 },
    { args: [[2, 1, 2]], expected: 3 },
    { args: [[1, 2, 1]], expected: 3 },
    { args: [[2, 2, 2]], expected: 6 },
    { args: [[3, 1, 3]], expected: 3 },
    { args: [[1, 3, 1]], expected: 3 },
    { args: [[5, 1, 1]], expected: 5 },
    { args: [[1, 1, 5]], expected: 5 },
    { args: [[1, 2, 3]], expected: 4 },
    { args: [[3, 2, 1]], expected: 4 },
    { args: [[2, 3, 3, 2]], expected: 8 },
    { args: [[3, 2, 2, 3]], expected: 8 },
    { args: [[4, 2, 0, 3]], expected: 4 },
    { args: [[0, 3, 0, 3]], expected: 3 },
    { args: [[3, 0, 3, 0]], expected: 3 },
    { args: [[1, 2, 3, 4, 5]], expected: 9 },
    { args: [[5, 4, 3, 2, 1]], expected: 9 },
    { args: [[1, 2, 3, 2, 1]], expected: 6 },
    { args: [[3, 2, 1, 2, 3]], expected: 5 },
    { args: [[2, 4, 4, 2]], expected: 8 },
    { args: [[4, 2, 2, 4]], expected: 8 },
    { args: [[6, 1, 5, 4, 5, 1, 6]], expected: 12 },
    { args: [[1, 5, 4, 5, 1]], expected: 12 },
    { args: [[5, 4, 5]], expected: 12 },
    { args: [[5, 5, 4, 5, 5]], expected: 20 },
    { args: [[2, 1, 4, 5, 1, 3, 3]], expected: 8 },
    { args: [[3, 3, 1, 5, 4, 1, 2]], expected: 8 },
    { args: [[4, 4, 0, 4, 4, 4]], expected: 12 },
    { args: [[4, 4, 4, 0, 4, 4]], expected: 12 },
    { args: [[1, 1, 1, 1, 9]], expected: 9 },
    { args: [[9, 1, 1, 1, 1]], expected: 9 },
    { args: [[1, 1, 9, 1, 1]], expected: 9 },
    { args: [[2, 2, 9, 2, 2]], expected: 10 },
    { args: [[3, 6, 5, 7, 4, 8, 1, 0]], expected: 20 },
    { args: [[0, 1, 8, 4, 7, 5, 6, 3]], expected: 20 },
    { args: [[7, 7, 7, 1, 7, 7, 7, 7]], expected: 28 },
    { args: [[2, 3, 4, 5, 6, 1]], expected: 12 },
    { args: [[1, 6, 5, 4, 3, 2]], expected: 12 },
    { args: [[5, 6, 7, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1]], expected: 20 },
    { args: [[1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 7, 6, 5]], expected: 20 },
    { args: [[3, 1, 3, 1, 3, 1, 3]], expected: 7 },
    { args: [[1, 3, 1, 3, 1, 3, 1]], expected: 7 },
    { args: [[100000, 100000]], expected: 200000 },
    { args: [[100000, 0, 100000]], expected: 100000 },
    { args: [[1001, 1001]], expected: 2002 },
    { args: [[1500, 1200, 1300]], expected: 3600 },
    { args: [[99999, 100000, 99999]], expected: 299997 },
    { args: [[1, 100000]], expected: 100000 },
    { args: [[8, 9, 10, 11]], expected: 32 },
    { args: [[11, 10, 9, 8]], expected: 32 },
    { args: [[10, 2, 10, 2, 10]], expected: 10 },
    { args: [[4, 3, 5, 3, 4]], expected: 15 },
    { args: [[6, 5, 4, 5, 6, 0, 9, 9]], expected: 20 },
    { args: [[2, 2, 2, 5, 2, 2, 2, 0, 3, 3, 3, 3]], expected: 14 },
    { args: [[1, 2, 2, 3, 3, 3, 2, 2, 1]], expected: 14 },
    { args: [[3, 3, 3, 2, 2, 1, 1, 1, 1, 1, 1]], expected: 11 },
    { args: [[0, 0, 0, 1, 0, 0]], expected: 1 },
    { args: [[1000000]], expected: 1000000 },
    { args: [[1000000, 1000000]], expected: 2000000 },
    { args: [[1000000, 0, 999999]], expected: 1000000 },
    { args: [[1, 1000000, 1]], expected: 1000000 },
    { args: [STAIRS_UP], expected: largestRectangle(STAIRS_UP) },
    { args: [STAIRS_DOWN], expected: largestRectangle(STAIRS_DOWN) },
    { args: [SCRAMBLED], expected: largestRectangle(SCRAMBLED) },
    { args: [WALL], expected: largestRectangle(WALL) },
  ],
};
