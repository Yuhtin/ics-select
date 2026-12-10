import type { ProblemSeed } from './types';

type Interval = [number, number];

// The official algorithm, used to derive the expected output of the generated cases.
function mergeIntervals(intervals: Interval[]): Interval[] {
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged: Interval[] = [];
  for (const [start, end] of sorted) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

// 3 * 10^4 intervals. The first 29990 are short, in scrambled order, and no
// two of them touch. The last ten are long and, together, cover all the
// short ones.
const SHORT_THEN_LONG: Interval[] = [
  ...Array.from({ length: 29_990 }, (_, i): Interval => {
    const k = (i * 7_919) % 29_990;
    return [3 * k, 3 * k + 1];
  }),
  ...Array.from({ length: 10 }, (_, k): Interval => [9_000 * k, 9_000 * k + 8_999]),
];

// 4000 intervals with scrambled positions and sizes.
const SCRAMBLED: Interval[] = (() => {
  let seed = 56;
  const next = (bound: number): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % bound;
  };
  return Array.from({ length: 4_000 }, (): Interval => {
    const start = next(99_900);
    return [start, start + next(60)];
  });
})();

export const mergeIntervalsProblem: ProblemSeed = {
  slug: 'merge-intervals',
  title: 'Merge Intervals',
  libraryItem: { title: 'LeetCode 56 — Merge Intervals', url: 'https://leetcode.com/problems/merge-intervals/' },
  statement: `Cada intervalo é um par \`[início, fim]\` de inteiros, com \`início <= fim\`, e cobre todos os pontos de \`início\` até \`fim\`, incluindo as duas pontas. Um intervalo como \`[5, 5]\` cobre um ponto só.

Você recebe a lista \`intervals\`, em qualquer ordem. Intervalos da lista podem se sobrepor, um pode estar inteiro dentro de outro, e o mesmo intervalo pode aparecer mais de uma vez.

Junte os intervalos que têm algum ponto em comum, até que não reste nenhum par assim: cada grupo de intervalos ligados entre si vira um intervalo único, do menor início ao maior fim do grupo. Encostar já conta: \`[1, 2]\` e \`[2, 5]\` têm o ponto \`2\` em comum e viram \`[1, 5]\`. Já \`[1, 2]\` e \`[3, 4]\` não têm ponto em comum e continuam separados.

Devolva a lista dos intervalos que sobram. Cada um é uma lista de dois inteiros, \`[início, fim]\`, nessa ordem. A ordem dos intervalos dentro da lista não importa.

## Restrições

- \`1 <= len(intervals) <= 3 * 10^4\`
- \`0 <= início <= fim <= 10^5\`

## Para ir além

Comparar cada intervalo com todos os outros, repetindo enquanto houver o que juntar, funciona, mas custa \`O(n²)\` ou mais. Em que ordem os intervalos precisariam estar para uma única passada bastar?`,
  functionName: 'merge',
  params: [{ name: 'intervals', type: 'list[list[int]]' }],
  returnType: 'list[list[int]]',
  starterCode: `def merge(intervals: list[list[int]]) -> list[list[int]]:
    # Write your solution here
    pass`,
  comparison: 'ANY_ORDER_OUTER',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Com os intervalos em qualquer ordem, um intervalo que aparece no fim da lista pode ligar dois grupos que pareciam separados. Ordenar pelo início acaba com essa surpresa.',
    'Depois de ordenar pelo início, percorra a lista mantendo o grupo que está sendo montado. Um intervalo que começa em um ponto que o grupo já cobre entra no grupo; um que começa depois do fim do grupo abre um grupo novo, e o anterior está pronto.',
    'Compare o início do intervalo com o fim do grupo, não com o fim do intervalo anterior: um intervalo longo pode conter vários curtos que vêm depois dele. Pelo mesmo motivo, ao juntar, o fim do grupo é o maior entre o fim atual e o do intervalo que entrou.',
  ],
  solutionCode: `def merge(intervals: list[list[int]]) -> list[list[int]]:
    merged = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged
`,
  solutionExplanation: `Com os intervalos ordenados pelo início, os que pertencem ao mesmo grupo ficam em posições seguidas. O último item de \`merged\` é o grupo em construção, e cada intervalo da lista ordenada cai em um de dois casos.

Se ele começa em um ponto que o grupo já cobre (\`start <= merged[-1][1]\`), faz parte do grupo. O início do grupo não muda, porque a ordenação garante que nenhum intervalo posterior começa antes dele. O fim passa a ser o maior entre o fim do grupo e o do intervalo: usar \`max\` é necessário porque o intervalo pode estar inteiro dentro do grupo, como \`[2, 3]\` dentro de \`[1, 10]\`.

Se ele começa depois do fim do grupo, nenhum intervalo seguinte alcança esse grupo, já que todos começam ainda mais tarde. O grupo está fechado e o intervalo abre um novo.

A comparação é \`<=\` porque intervalos que se encostam têm um ponto em comum. E ela é feita contra o fim do grupo, que pode ter vindo de um intervalo bem anterior, não contra o intervalo imediatamente antes na lista.

A solução monta listas novas, sem alterar as que recebeu.

Tempo \`O(n log n)\`, dominado pela ordenação; a passada é \`O(n)\`. Espaço \`O(n)\` para a lista ordenada e para a resposta.`,
  examples: [
    { args: [[[5, 8], [1, 3], [2, 4]]], expected: [[1, 4], [5, 8]] },
    { args: [[[1, 2], [7, 9], [2, 5]]], expected: [[1, 5], [7, 9]] },
    { args: [[[6, 6], [1, 10], [3, 4]]], expected: [[1, 10]] },
  ],
  battery: [
    { args: [[[1, 2]]], expected: [[1, 2]] },
    { args: [[[5, 5]]], expected: [[5, 5]] },
    { args: [[[1, 2], [3, 4]]], expected: [[1, 2], [3, 4]] },
    { args: [[[3, 4], [1, 2]]], expected: [[1, 2], [3, 4]] },
    { args: [[[1, 2], [2, 3]]], expected: [[1, 3]] },
    { args: [[[2, 3], [1, 2]]], expected: [[1, 3]] },
    { args: [[[1, 5], [2, 3]]], expected: [[1, 5]] },
    { args: [[[2, 3], [1, 5]]], expected: [[1, 5]] },
    { args: [[[1, 3], [1, 3]]], expected: [[1, 3]] },
    { args: [[[1, 5], [1, 2]]], expected: [[1, 5]] },
    { args: [[[1, 2], [1, 5]]], expected: [[1, 5]] },
    { args: [[[5, 5], [5, 5]]], expected: [[5, 5]] },
    { args: [[[5, 5], [5, 8]]], expected: [[5, 8]] },
    { args: [[[3, 5], [5, 5]]], expected: [[3, 5]] },
    { args: [[[1, 10], [2, 3], [4, 5]]], expected: [[1, 10]] },
    { args: [[[4, 5], [2, 3], [1, 10]]], expected: [[1, 10]] },
    { args: [[[1, 10], [2, 3], [4, 5], [11, 12]]], expected: [[1, 10], [11, 12]] },
    { args: [[[1, 4], [2, 5], [3, 6]]], expected: [[1, 6]] },
    { args: [[[3, 6], [1, 4], [2, 5]]], expected: [[1, 6]] },
    { args: [[[1, 2], [3, 4], [5, 6]]], expected: [[1, 2], [3, 4], [5, 6]] },
    { args: [[[5, 6], [3, 4], [1, 2]]], expected: [[1, 2], [3, 4], [5, 6]] },
    { args: [[[1, 3], [5, 7], [2, 6]]], expected: [[1, 7]] },
    { args: [[[1, 3], [5, 7], [9, 11], [2, 10]]], expected: [[1, 11]] },
    { args: [[[2, 11], [10, 12]]], expected: [[2, 12]] },
    { args: [[[10, 12], [2, 3]]], expected: [[2, 3], [10, 12]] },
    { args: [[[0, 0], [1, 1], [2, 2]]], expected: [[0, 0], [1, 1], [2, 2]] },
    { args: [[[0, 0], [0, 1], [1, 1]]], expected: [[0, 1]] },
    { args: [[[0, 100000]]], expected: [[0, 100000]] },
    { args: [[[99999, 100000], [0, 1]]], expected: [[0, 1], [99999, 100000]] },
    { args: [[[3, 9], [1, 1]]], expected: [[1, 1], [3, 9]] },
    { args: [[[3, 9], [2, 3]]], expected: [[2, 9]] },
    { args: [[[3, 9], [1, 9]]], expected: [[1, 9]] },
    { args: [[[3, 9], [2, 12]]], expected: [[2, 12]] },
    { args: [[[100000, 100000], [0, 0]]], expected: [[0, 0], [100000, 100000]] },
    { args: [[[7, 9], [1, 2], [8, 8], [2, 3], [5, 6]]], expected: [[1, 3], [5, 6], [7, 9]] },
    { args: [[[1, 2], [2, 3], [3, 4], [4, 5]]], expected: [[1, 5]] },
    { args: [[[4, 5], [1, 2], [3, 4], [2, 3]]], expected: [[1, 5]] },
    { args: [[[1, 5], [6, 10]]], expected: [[1, 5], [6, 10]] },
    { args: [[[1, 5], [5, 10], [10, 15], [16, 20]]], expected: [[1, 15], [16, 20]] },
    { args: [[[2, 4], [2, 4], [2, 4]]], expected: [[2, 4]] },
    { args: [[[1, 3], [2, 2]]], expected: [[1, 3]] },
    { args: [[[6, 8], [1, 9], [2, 4], [4, 7]]], expected: [[1, 9]] },
    { args: [[[8, 9], [1, 2], [4, 6], [2, 4], [6, 8]]], expected: [[1, 9]] },
    { args: [[[1, 2], [4, 5], [7, 8], [2, 4], [5, 7]]], expected: [[1, 8]] },
    { args: [[[3, 3], [1, 1], [2, 2], [1, 3]]], expected: [[1, 3]] },
    { args: [SHORT_THEN_LONG], expected: mergeIntervals(SHORT_THEN_LONG) },
    { args: [SCRAMBLED], expected: mergeIntervals(SCRAMBLED) },
  ],
};
