import type { ProblemSeed } from './types';

type Interval = [number, number];

// The official algorithm, used to derive the expected output of the generated cases.
function removalsNeeded(intervals: Interval[]): number {
  const byEnd = [...intervals].sort((a, b) => a[1] - b[1]);
  let kept = 0;
  let lastEnd = -1;
  for (const [start, end] of byEnd) {
    if (start >= lastEnd) {
      kept += 1;
      lastEnd = end;
    }
  }
  return intervals.length - kept;
}

// `count` intervals with scrambled starts below `span` and lengths from 1 to `longest`.
function scrambled(count: number, span: number, longest: number, start: number): Interval[] {
  let seed = start;
  const next = (bound: number): number => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % bound;
  };
  return Array.from({ length: count }, (): Interval => {
    const begin = next(span);
    return [begin, begin + 1 + next(longest)];
  });
}

// 3 * 10^4 short intervals crowded into the first thousand coordinates, and
// 5000 intervals of very different lengths spread over the whole range.
const CROWDED = scrambled(30_000, 990, 9, 435);
const SPREAD = scrambled(5_000, 9_000, 1_000, 1_435);

export const nonOverlappingIntervals: ProblemSeed = {
  slug: 'non-overlapping-intervals',
  title: 'Non-overlapping Intervals',
  libraryItem: {
    title: 'LeetCode 435 — Non Overlapping Intervals',
    url: 'https://leetcode.com/problems/non-overlapping-intervals/',
  },
  statement: `Cada intervalo é um par \`[início, fim]\` de inteiros, com \`início < fim\`. Pense em reservas de uma mesma sala: a reserva \`[2, 5]\` ocupa a sala do instante 2 ao instante 5.

Dois intervalos se sobrepõem quando existe um trecho de tempo que pertence aos dois. Intervalos que só se encostam não se sobrepõem: \`[1, 3]\` e \`[3, 5]\` podem conviver, porque um termina no instante em que o outro começa. Dois intervalos iguais se sobrepõem.

Você recebe a lista \`intervals\`, em qualquer ordem. Devolva a menor quantidade de intervalos que é preciso retirar da lista para que, entre os que ficam, nenhum par se sobreponha.

## Restrições

- \`1 <= len(intervals) <= 3 * 10^4\`
- \`0 <= início < fim <= 10^4\`

## Para ir além

Retirar o mínimo é o mesmo que manter o máximo. Qual intervalo é sempre seguro manter primeiro: o que começa mais cedo, o mais curto ou o que termina mais cedo? Procure um contraexemplo para cada candidato antes de escolher.`,
  functionName: 'erase_overlap_intervals',
  params: [{ name: 'intervals', type: 'list[list[int]]' }],
  returnType: 'int',
  starterCode: `def erase_overlap_intervals(intervals: list[list[int]]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Inverta a pergunta: em vez de contar quantos retirar, descubra o maior número de intervalos que podem ficar sem que dois se sobreponham. A resposta é o total menos esse número.',
    'Regras como "manter o que começa primeiro" ou "retirar o mais longo" falham: um intervalo que começa cedo pode ser enorme e bloquear vários outros, e o mais longo nem sempre é o que atrapalha. Olhe para onde cada intervalo termina.',
    'Entre todos os intervalos, o que termina mais cedo deixa o maior espaço livre para os demais: sempre existe uma escolha ótima que fica com ele. Ordene pelo fim e percorra, mantendo cada intervalo que começa no fim do último mantido ou depois dele. Começar exatamente nesse fim é permitido.',
  ],
  solutionCode: `def erase_overlap_intervals(intervals: list[list[int]]) -> int:
    kept = 0
    last_end = None
    for start, end in sorted(intervals, key=lambda interval: interval[1]):
        if last_end is None or start >= last_end:
            kept += 1
            last_end = end
    return len(intervals) - kept
`,
  solutionExplanation: `Retirar o mínimo de intervalos é o mesmo que manter o máximo. A solução conta quantos intervalos dá para manter e subtrai do total.

Os intervalos são percorridos em ordem crescente de fim. Um intervalo é mantido quando começa no fim do último mantido ou depois dele (\`start >= last_end\`); se começa antes, ele se sobrepõe ao último mantido e é descartado. A comparação aceita a igualdade porque intervalos que só se encostam não se sobrepõem.

Por que essa escolha gulosa é ótima: considere o intervalo que termina mais cedo entre os que ainda podem ser usados. Em qualquer conjunto válido, o primeiro intervalo pode ser trocado por ele sem criar sobreposição, pois ele termina no mesmo instante ou antes e, portanto, deixa livre pelo menos o mesmo espaço para os seguintes. Logo existe uma solução ótima que o contém, e o mesmo argumento se repete para o que resta depois dele.

Ordenar pelo início e ficar com o primeiro que aparece não funciona: em \`[1, 10], [2, 3], [4, 5]\` isso manteria só \`[1, 10]\`, quando o melhor é retirá-lo e manter os outros dois.

Tempo \`O(n log n)\`, por causa da ordenação. Espaço \`O(n)\` para a lista ordenada.`,
  examples: [
    { args: [[[1, 4], [3, 6], [5, 8]]], expected: 1 },
    { args: [[[1, 3], [5, 7], [3, 5]]], expected: 0 },
    { args: [[[1, 10], [2, 3], [4, 5], [6, 7]]], expected: 1 },
  ],
  battery: [
    { args: [[[1, 2]]], expected: 0 },
    { args: [[[4, 6], [4, 6]]], expected: 1 },
    { args: [[[4, 6], [4, 6], [4, 6]]], expected: 2 },
    { args: [[[1, 2], [3, 4]]], expected: 0 },
    { args: [[[3, 4], [1, 2]]], expected: 0 },
    { args: [[[2, 3], [1, 2]]], expected: 0 },
    { args: [[[1, 3], [2, 4]]], expected: 1 },
    { args: [[[2, 4], [1, 3]]], expected: 1 },
    { args: [[[1, 5], [2, 3]]], expected: 1 },
    { args: [[[2, 3], [1, 5]]], expected: 1 },
    { args: [[[1, 10], [2, 3], [4, 5]]], expected: 1 },
    { args: [[[4, 5], [1, 10], [2, 3]]], expected: 1 },
    { args: [[[1, 4], [2, 5], [3, 6]]], expected: 2 },
    { args: [[[1, 2], [2, 3], [3, 4], [4, 5]]], expected: 0 },
    { args: [[[4, 5], [2, 3], [1, 2], [3, 4]]], expected: 0 },
    { args: [[[1, 10], [9, 12], [11, 14], [13, 23]]], expected: 2 },
    { args: [[[1, 5], [4, 7], [6, 10]]], expected: 1 },
    { args: [[[1, 3], [2, 5], [4, 7], [6, 9]]], expected: 2 },
    { args: [[[1, 3], [2, 5], [4, 6]]], expected: 1 },
    { args: [[[0, 1], [1, 2], [0, 2]]], expected: 1 },
    { args: [[[0, 5], [5, 10], [0, 10]]], expected: 1 },
    { args: [[[1, 100], [2, 3], [3, 4], [4, 5], [5, 6]]], expected: 1 },
    { args: [[[1, 2], [1, 3], [1, 4]]], expected: 2 },
    { args: [[[1, 4], [2, 4], [3, 4]]], expected: 2 },
    { args: [[[0, 10000]]], expected: 0 },
    { args: [[[9999, 10000], [0, 1]]], expected: 0 },
    { args: [[[5, 6], [1, 10], [2, 3], [7, 8]]], expected: 1 },
    { args: [[[1, 6], [5, 10], [2, 3], [3, 4], [7, 8], [8, 9]]], expected: 2 },
    { args: [[[1, 3], [2, 10], [4, 5], [6, 7]]], expected: 1 },
    { args: [[[6, 7], [2, 10], [1, 3], [4, 5]]], expected: 1 },
    { args: [[[1, 2], [1, 2], [2, 3], [2, 3]]], expected: 2 },
    { args: [[[1, 4], [1, 2], [2, 3], [3, 4]]], expected: 1 },
    { args: [[[1, 3], [2, 4], [3, 5], [4, 6], [5, 7]]], expected: 2 },
    { args: [[[1, 8], [2, 4], [3, 5], [6, 9], [7, 10]]], expected: 3 },
    { args: [[[1, 3], [4, 6], [2, 5], [7, 9], [6, 8], [10, 12], [9, 11]]], expected: 3 },
    { args: [[[0, 3], [2, 5], [4, 7], [1, 2], [3, 4], [5, 6]]], expected: 3 },
    { args: [[[1, 7], [2, 3], [4, 5], [6, 9], [8, 10]]], expected: 2 },
    { args: [[[10, 20], [1, 11], [19, 30], [12, 18]]], expected: 1 },
    { args: [[[3, 7], [1, 2], [7, 9], [1, 5], [6, 9]]], expected: 2 },
    { args: [[[6, 9], [1, 5], [7, 9], [1, 2], [3, 7]]], expected: 2 },
    { args: [[[1, 20], [18, 22], [21, 25], [24, 28], [27, 40]]], expected: 2 },
    { args: [CROWDED], expected: removalsNeeded(CROWDED) },
    { args: [SPREAD], expected: removalsNeeded(SPREAD) },
  ],
};
