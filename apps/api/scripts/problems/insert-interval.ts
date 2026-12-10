import type { ProblemSeed } from './types';

type Interval = [number, number];

// The official algorithm, used to derive the expected output of the generated cases.
function insertInterval(intervals: Interval[], added: Interval): Interval[] {
  let [start, end] = added;
  const result: Interval[] = [];
  let i = 0;
  for (; i < intervals.length; i += 1) {
    const current = intervals[i];
    if (!current || current[1] >= start) break;
    result.push(current);
  }
  for (; i < intervals.length; i += 1) {
    const current = intervals[i];
    if (!current || current[0] > end) break;
    start = Math.min(start, current[0]);
    end = Math.max(end, current[1]);
  }
  result.push([start, end]);
  return [...result, ...intervals.slice(i)];
}

// 5000 intervals of the same size at regular distances, up to the largest
// allowed coordinate. The new interval starts inside one of them, ends
// inside another and covers thousands in between.
const EVENLY_SPACED: Interval[] = Array.from({ length: 5_000 }, (_, i) => [200 * i, 200 * i + 120]);
const WIDE_INTERVAL: Interval = [200_050, 800_010];

// 4000 intervals with scrambled sizes and distances. The new interval fits
// in the gap between two of them, close to the end, without touching either.
const SCRAMBLED: Interval[] = (() => {
  let seed = 57;
  const next = (bound: number): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % bound;
  };
  let position = 0;
  return Array.from({ length: 4_000 }, (): Interval => {
    const start = position + 3 + next(10);
    const end = start + next(12);
    position = end;
    return [start, end];
  });
})();
const IN_A_GAP: Interval = [(SCRAMBLED[3_990]?.[1] ?? 0) + 1, (SCRAMBLED[3_991]?.[0] ?? 0) - 1];

export const insertIntervalProblem: ProblemSeed = {
  slug: 'insert-interval',
  title: 'Insert Interval',
  libraryItem: { title: 'LeetCode 57 — Insert Interval', url: 'https://leetcode.com/problems/insert-interval/' },
  statement: `Cada intervalo é um par \`[início, fim]\` de inteiros, com \`início <= fim\`, e cobre todos os pontos de \`início\` até \`fim\`, incluindo as duas pontas.

Você recebe a lista \`intervals\`, já organizada: os intervalos estão em ordem crescente de início e há sempre um espaço entre um e o seguinte, ou seja, cada intervalo termina antes de o próximo começar. Recebe também um intervalo a mais, \`new_interval\`.

Acrescente \`new_interval\` à lista de modo que ela continue organizada. Se ele tiver algum ponto em comum com intervalos da lista, todos os envolvidos se fundem em um só, que vai do menor início ao maior fim. Encostar já conta: \`[1, 3]\` e \`[3, 6]\` têm o ponto \`3\` em comum e viram \`[1, 6]\`. Já \`[1, 2]\` e \`[3, 4]\` não têm ponto em comum e continuam separados.

Devolva a lista resultante, em ordem crescente de início. Cada intervalo da resposta é uma lista de dois inteiros.

## Restrições

- \`0 <= len(intervals) <= 5000\`
- \`0 <= início <= fim <= 10^6\`, em \`intervals\` e em \`new_interval\`
- \`intervals[i][1] < intervals[i + 1][0]\`: a lista vem ordenada e sem intervalos que se encostam.

## Para ir além

Juntar tudo, ordenar e fundir resolve em \`O(n log n)\`. A lista já vem ordenada: consegue resolver em uma passada só?`,
  functionName: 'insert',
  params: [
    { name: 'intervals', type: 'list[list[int]]' },
    { name: 'new_interval', type: 'list[int]' },
  ],
  returnType: 'list[list[int]]',
  starterCode: `def insert(intervals: list[list[int]], new_interval: list[int]) -> list[list[int]]:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Em relação ao intervalo novo, cada intervalo da lista está em uma de três situações: termina antes de o novo começar, começa depois de o novo terminar, ou tem algum ponto em comum com ele.',
    'Como a lista está ordenada, essas três situações aparecem em blocos, nessa ordem: primeiro os que ficam inteiros à esquerda, depois os que se fundem com o novo, por fim os que ficam inteiros à direita. Qualquer um dos blocos pode estar vazio.',
    'Copie o primeiro bloco. No segundo, vá alargando o intervalo novo: o início passa a ser o menor dos inícios e o fim o maior dos fins. Só então acrescente o intervalo alargado e copie o resto. Confira as comparações com um caso em que os intervalos apenas se encostam, e os casos em que o novo vai para o começo ou para o fim da lista.',
  ],
  solutionCode: `def insert(intervals: list[list[int]], new_interval: list[int]) -> list[list[int]]:
    start, end = new_interval
    result = []
    i = 0
    n = len(intervals)
    while i < n and intervals[i][1] < start:
        result.append(intervals[i])
        i += 1
    while i < n and intervals[i][0] <= end:
        start = min(start, intervals[i][0])
        end = max(end, intervals[i][1])
        i += 1
    result.append([start, end])
    while i < n:
        result.append(intervals[i])
        i += 1
    return result
`,
  solutionExplanation: `A lista ordenada se divide em três blocos, e a solução percorre um de cada vez.

O primeiro laço copia os intervalos que terminam antes de o novo começar (\`fim < start\`). Eles não têm ponto em comum com o novo e ficam à esquerda dele.

O segundo laço trata os intervalos que têm ponto em comum com o novo. O primeiro intervalo que sobrou termina em \`start\` ou depois; se ele também começa em \`end\` ou antes, os dois se sobrepõem ou se encostam. Cada intervalo assim é absorvido: \`start\` vira o menor início e \`end\` o maior fim. Como \`end\` pode crescer, o teste \`intervals[i][0] <= end\` é refeito a cada passo com o valor atualizado.

Quando o segundo laço para, o intervalo alargado é acrescentado uma única vez, e o terceiro laço copia os intervalos restantes, que começam depois de \`end\`.

As comparações são \`<\` no primeiro laço e \`<=\` no segundo porque encostar conta como ponto em comum. Se algum bloco está vazio, o laço correspondente simplesmente não executa: isso cobre a lista vazia e o intervalo novo indo para o começo ou para o fim.

Tempo \`O(n)\`: cada intervalo é visitado uma vez. Espaço \`O(n)\` para a lista da resposta.`,
  examples: [
    { args: [[[2, 4], [7, 9], [12, 15]], [8, 13]], expected: [[2, 4], [7, 15]] },
    { args: [[[1, 3], [10, 12]], [5, 6]], expected: [[1, 3], [5, 6], [10, 12]] },
    { args: [[[1, 3], [6, 8]], [3, 6]], expected: [[1, 8]] },
  ],
  battery: [
    { args: [[], [4, 7]], expected: [[4, 7]] },
    { args: [[], [5, 5]], expected: [[5, 5]] },
    { args: [[[1, 2]], [3, 4]], expected: [[1, 2], [3, 4]] },
    { args: [[[3, 4]], [1, 2]], expected: [[1, 2], [3, 4]] },
    { args: [[[1, 3]], [3, 5]], expected: [[1, 5]] },
    { args: [[[3, 5]], [1, 3]], expected: [[1, 5]] },
    { args: [[[1, 5]], [2, 3]], expected: [[1, 5]] },
    { args: [[[2, 3]], [1, 5]], expected: [[1, 5]] },
    { args: [[[1, 5]], [1, 5]], expected: [[1, 5]] },
    { args: [[[1, 5]], [5, 5]], expected: [[1, 5]] },
    { args: [[[1, 5]], [1, 1]], expected: [[1, 5]] },
    { args: [[[1, 5]], [3, 3]], expected: [[1, 5]] },
    { args: [[[1, 5]], [0, 0]], expected: [[0, 0], [1, 5]] },
    { args: [[[1, 5]], [6, 6]], expected: [[1, 5], [6, 6]] },
    { args: [[[1, 5]], [0, 1]], expected: [[0, 5]] },
    { args: [[[1, 5]], [4, 9]], expected: [[1, 9]] },
    { args: [[[4, 9]], [1, 5]], expected: [[1, 9]] },
    { args: [[[1, 2], [4, 5]], [3, 3]], expected: [[1, 2], [3, 3], [4, 5]] },
    { args: [[[1, 2], [5, 6]], [3, 4]], expected: [[1, 2], [3, 4], [5, 6]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [0, 20]], expected: [[0, 20]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [5, 7]], expected: [[1, 2], [4, 8], [10, 11]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [6, 6]], expected: [[1, 2], [4, 5], [6, 6], [7, 8], [10, 11]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [2, 10]], expected: [[1, 11]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [12, 13]], expected: [[1, 2], [4, 5], [7, 8], [10, 11], [12, 13]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [11, 13]], expected: [[1, 2], [4, 5], [7, 8], [10, 13]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [0, 1]], expected: [[0, 2], [4, 5], [7, 8], [10, 11]] },
    { args: [[[1, 2], [4, 5], [7, 8], [10, 11]], [0, 0]], expected: [[0, 0], [1, 2], [4, 5], [7, 8], [10, 11]] },
    { args: [[[1, 2], [4, 5], [7, 8]], [3, 9]], expected: [[1, 2], [3, 9]] },
    { args: [[[1, 2], [4, 5], [7, 8]], [0, 6]], expected: [[0, 6], [7, 8]] },
    { args: [[[5, 7]], [0, 5]], expected: [[0, 7]] },
    { args: [[[5, 7]], [7, 9]], expected: [[5, 9]] },
    { args: [[[0, 0]], [0, 0]], expected: [[0, 0]] },
    { args: [[[0, 0], [2, 2]], [1, 1]], expected: [[0, 0], [1, 1], [2, 2]] },
    { args: [[[0, 0], [2, 2]], [0, 2]], expected: [[0, 2]] },
    { args: [[[1, 10]], [2, 3]], expected: [[1, 10]] },
    { args: [[[1, 3], [5, 10]], [2, 6]], expected: [[1, 10]] },
    { args: [[[1, 4], [9, 12]], [2, 7]], expected: [[1, 7], [9, 12]] },
    { args: [[[1, 4], [9, 12]], [6, 10]], expected: [[1, 4], [6, 12]] },
    { args: [[[1, 2], [3, 4], [5, 6], [7, 8]], [4, 5]], expected: [[1, 2], [3, 6], [7, 8]] },
    { args: [[[1, 5], [10, 15], [20, 25]], [5, 10]], expected: [[1, 15], [20, 25]] },
    { args: [[[1, 5], [10, 15], [20, 25]], [16, 19]], expected: [[1, 5], [10, 15], [16, 19], [20, 25]] },
    { args: [[[1, 5], [10, 15], [20, 25]], [12, 13]], expected: [[1, 5], [10, 15], [20, 25]] },
    { args: [[[1, 5], [10, 15], [20, 25]], [7, 22]], expected: [[1, 5], [7, 25]] },
    { args: [[[3, 5], [8, 9], [12, 30]], [1, 9]], expected: [[1, 9], [12, 30]] },
    { args: [[[3, 5], [8, 9], [12, 30]], [4, 40]], expected: [[3, 40]] },
    { args: [[[0, 100000]], [5, 9]], expected: [[0, 100000]] },
    { args: [[[99990, 99995]], [99995, 100000]], expected: [[99990, 100000]] },
    { args: [[[0, 1], [50000, 50001]], [2, 49999]], expected: [[0, 1], [2, 49999], [50000, 50001]] },
    { args: [[[0, 1000000]], [0, 0]], expected: [[0, 1000000]] },
    { args: [[[0, 0], [999990, 999995]], [999996, 1000000]], expected: [[0, 0], [999990, 999995], [999996, 1000000]] },
    { args: [[[2, 400000], [600000, 999998]], [400000, 600000]], expected: [[2, 999998]] },
    { args: [EVENLY_SPACED, WIDE_INTERVAL], expected: insertInterval(EVENLY_SPACED, WIDE_INTERVAL) },
    { args: [SCRAMBLED, IN_A_GAP], expected: insertInterval(SCRAMBLED, IN_A_GAP) },
  ],
};
