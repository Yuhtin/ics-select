import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function daysUntilWarmer(temperatures: number[]): number[] {
  const at = (i: number): number => temperatures[i] ?? 0;
  const wait = temperatures.map(() => 0);
  const waiting: number[] = [];
  for (let day = 0; day < temperatures.length; day += 1) {
    for (;;) {
      const earlier = waiting[waiting.length - 1];
      if (earlier === undefined || at(earlier) >= at(day)) break;
      waiting.pop();
      wait[earlier] = day - earlier;
    }
    waiting.push(day);
  }
  return wait;
}

// 6 * 10^4 days cooling down in steps, from 60 to -60 degrees: no day has a
// warmer one after it.
const COOLING: number[] = Array.from({ length: 60_000 }, (_, i) => 60 - Math.floor((i * 121) / 60_000));

// 10^4 days cooling down in steps from 59 to -40 degrees, then one day at 60.
const LONG_WAIT: number[] = [...Array.from({ length: 9_999 }, (_, i) => 59 - Math.floor((i * 100) / 9_999)), 60];

// 5000 days with scrambled temperatures from -60 to 60.
const SCRAMBLED: number[] = (() => {
  let seed = 739;
  return Array.from({ length: 5_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return (seed % 121) - 60;
  });
})();

// 4000 days mixing a fast cycle with a slow one.
const CYCLES: number[] = Array.from({ length: 4_000 }, (_, i) => ((i * 37) % 61) - (i % 5) * 12);

export const dailyTemperatures: ProblemSeed = {
  slug: 'daily-temperatures',
  title: 'Daily Temperatures',
  libraryItem: {
    title: 'LeetCode 739 — Daily Temperatures',
    url: 'https://leetcode.com/problems/daily-temperatures/',
  },
  statement: `Uma estação registrou a temperatura de vários dias seguidos, em graus Celsius: \`temperatures[i]\` é a temperatura do dia \`i\`.

Para cada dia, descubra quantos dias é preciso esperar até o próximo dia **mais quente** que ele. Um dia com a mesma temperatura não conta: precisa ser estritamente maior. Se depois dele não houver nenhum dia mais quente, a espera é \`0\`.

Devolva uma lista do mesmo tamanho de \`temperatures\`, com a espera de cada dia na posição dele.

Em \`[18, 21, 17, 15, 19, 25]\`, o dia 0 espera 1 dia (o dia 1 já é mais quente). O dia 1, com 21 graus, só é superado no dia 5: espera 4. O último dia não tem nenhum depois dele e fica com \`0\`.

## Restrições

- \`1 <= len(temperatures) <= 6 * 10^4\`
- \`-60 <= temperatures[i] <= 60\`

## Para ir além

Olhar, para cada dia, todos os dias seguintes até achar um mais quente custa \`O(n²)\` quando as esperas são longas. Dá para resolver passando por cada dia um número fixo de vezes?`,
  functionName: 'daily_temperatures',
  params: [{ name: 'temperatures', type: 'list[int]' }],
  returnType: 'list[int]',
  starterCode: `def daily_temperatures(temperatures: list[int]) -> list[int]:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Percorra os dias em ordem e pense nos dias que ainda estão esperando por um mais quente. Quando chega um dia novo, ele pode encerrar a espera de vários desses dias de uma vez.',
    'Os dias que ainda esperam têm uma propriedade: do mais antigo para o mais recente, as temperaturas nunca aumentam. Se aumentassem, o mais recente já teria encerrado a espera do anterior.',
    'Por causa disso, o dia novo só precisa olhar para o dia em espera mais recente. Se for mais quente que ele, resolve esse dia, tira-o da espera e repete com o seguinte; quando encontra um que não consegue superar, nenhum dos mais antigos será superado também. Uma pilha de índices faz exatamente isso.',
  ],
  solutionCode: `def daily_temperatures(temperatures: list[int]) -> list[int]:
    wait = [0] * len(temperatures)
    waiting = []
    for day, temperature in enumerate(temperatures):
        while waiting and temperatures[waiting[-1]] < temperature:
            earlier = waiting.pop()
            wait[earlier] = day - earlier
        waiting.append(day)
    return wait
`,
  solutionExplanation: `A pilha \`waiting\` guarda os índices dos dias que ainda não encontraram um dia mais quente. Do fundo para o topo, as temperaturas desses dias nunca aumentam: um dia só entra na pilha depois de ter retirado dela todos os dias mais frios que ele.

Quando chega o dia \`day\`, a solução compara a temperatura dele com a do dia no topo da pilha. Se o topo é mais frio, \`day\` é o primeiro dia mais quente depois dele: todos os dias entre os dois já passaram pela mesma comparação e não o retiraram. A espera é a diferença entre os índices, o topo sai da pilha e a comparação se repete com o novo topo.

O laço para quando o topo é tão quente quanto \`day\` ou mais quente. Como as temperaturas abaixo dele na pilha são maiores ou iguais, nenhum outro dia em espera é superado por \`day\`. Aí \`day\` entra na pilha.

A comparação é \`<\`, e não \`<=\`, porque um dia de temperatura igual não encerra a espera.

Os dias que sobram na pilha no fim não têm dia mais quente depois deles. A lista \`wait\` começa toda com \`0\`, então eles já estão com a resposta certa.

Tempo \`O(n)\`: cada dia entra na pilha uma vez e sai no máximo uma vez, então o \`while\` faz no máximo \`n\` retiradas ao longo de toda a execução. Espaço \`O(n)\` para a pilha, no pior caso em que as temperaturas só caem.`,
  examples: [
    { args: [[18, 21, 17, 15, 19, 25]], expected: [1, 4, 2, 1, 1, 0] },
    { args: [[-3, -8, -8, 0, -1]], expected: [3, 2, 1, 0, 0] },
    { args: [[30, 28, 28, 12]], expected: [0, 0, 0, 0] },
  ],
  battery: [
    { args: [[20]], expected: [0] },
    { args: [[-60]], expected: [0] },
    { args: [[60]], expected: [0] },
    { args: [[20, 21]], expected: [1, 0] },
    { args: [[21, 20]], expected: [0, 0] },
    { args: [[20, 20]], expected: [0, 0] },
    { args: [[-60, 60]], expected: [1, 0] },
    { args: [[60, -60]], expected: [0, 0] },
    { args: [[-60, -59]], expected: [1, 0] },
    { args: [[59, 60]], expected: [1, 0] },
    { args: [[45, -50]], expected: [0, 0] },
    { args: [[40, -60]], expected: [0, 0] },
    { args: [[-5, -6]], expected: [0, 0] },
    { args: [[-6, -5]], expected: [1, 0] },
    { args: [[0, -1, 1]], expected: [2, 1, 0] },
    { args: [[9, 10]], expected: [1, 0] },
    { args: [[10, 9]], expected: [0, 0] },
    { args: [[-9, -10]], expected: [0, 0] },
    { args: [[-10, -9]], expected: [1, 0] },
    { args: [[5, 5, 6]], expected: [2, 1, 0] },
    { args: [[5, 6, 6]], expected: [1, 0, 0] },
    { args: [[6, 5, 5]], expected: [0, 0, 0] },
    { args: [[7, 5, 6]], expected: [0, 1, 0] },
    { args: [[5, 7, 6]], expected: [1, 0, 0] },
    { args: [[5, 6, 7]], expected: [1, 1, 0] },
    { args: [[7, 6, 5]], expected: [0, 0, 0] },
    { args: [[7, 6, 8]], expected: [2, 1, 0] },
    { args: [[6, 4, 5, 3, 7]], expected: [4, 1, 2, 1, 0] },
    { args: [[1, 2, 3, 4, 5]], expected: [1, 1, 1, 1, 0] },
    { args: [[5, 4, 3, 2, 1]], expected: [0, 0, 0, 0, 0] },
    { args: [[5, 4, 3, 2, 6]], expected: [4, 3, 2, 1, 0] },
    { args: [[3, 3, 3, 3]], expected: [0, 0, 0, 0] },
    { args: [[3, 3, 3, 4]], expected: [3, 2, 1, 0] },
    { args: [[4, 3, 3, 3]], expected: [0, 0, 0, 0] },
    { args: [[8, 2, 4, 6, 9]], expected: [4, 1, 1, 1, 0] },
    { args: [[8, 6, 4, 2, 9]], expected: [4, 3, 2, 1, 0] },
    { args: [[8, 6, 7, 5, 9, 4, 10]], expected: [4, 1, 2, 1, 2, 1, 0] },
    { args: [[2, 9, 3, 8, 4, 7, 5, 6]], expected: [1, 0, 1, 0, 1, 0, 1, 0] },
    { args: [[6, 5, 7, 4, 8, 3, 9, 2]], expected: [2, 1, 2, 1, 2, 1, 0, 0] },
    { args: [[10, 5, 6, 12, 11, 20]], expected: [3, 1, 1, 2, 1, 0] },
    { args: [[10, 5, 6, 12, 11, 4]], expected: [3, 1, 1, 0, 0, 0] },
    { args: [[-1, -2, -3, -2, -1, 0]], expected: [5, 3, 1, 1, 1, 0] },
    { args: [[0, -1, -2, -3, -2, -1]], expected: [0, 0, 3, 1, 1, 0] },
    { args: [[-20, -30, -10, -40, 0]], expected: [2, 1, 2, 1, 0] },
    { args: [[15, 14, 13, 16, 12, 11, 17]], expected: [3, 2, 1, 3, 2, 1, 0] },
    { args: [[30, 10, 10, 10, 10, 10, 10, 10, 31]], expected: [8, 7, 6, 5, 4, 3, 2, 1, 0] },
    { args: [[30, 10, 10, 10, 10, 10, 10, 31]], expected: [7, 6, 5, 4, 3, 2, 1, 0] },
    { args: [[30, 29, 28, 27, 26, 25, 24, 23, 22, 31]], expected: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
    { args: [[12, 15, 11, 13, 20, 13]], expected: [1, 3, 1, 1, 0, 0] },
    { args: [[25, 20, 22, 21, 23, 26]], expected: [5, 1, 2, 1, 1, 0] },
    { args: [[22, 22, 23, 23, 22, 22, 24]], expected: [2, 1, 4, 3, 2, 1, 0] },
    { args: [[3, 1, 2, 1, 2, 1, 4]], expected: [6, 1, 4, 1, 2, 1, 0] },
    { args: [[4, 1, 2, 1, 2, 1, 3]], expected: [0, 1, 4, 1, 2, 1, 0] },
    { args: [[1, 0, 0, 2, 0, 0, 3]], expected: [3, 2, 1, 3, 2, 1, 0] },
    { args: [[60, 59, 60, 59, 60]], expected: [0, 1, 0, 1, 0] },
    { args: [[-60, -59, -60, -59, -60]], expected: [1, 0, 1, 0, 0] },
    { args: [[0, 0, 0, 0, 0, 0, 0, 0, 0, 1]], expected: [9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
    { args: [[50, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 20, 51]], expected: [13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0] },
    { args: [[50, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 47, 49, 48, 51]], expected: [111, 110, 2, 1, 107, 2, 1, 104, 2, 1, 101, 2, 1, 98, 2, 1, 95, 2, 1, 92, 2, 1, 89, 2, 1, 86, 2, 1, 83, 2, 1, 80, 2, 1, 77, 2, 1, 74, 2, 1, 71, 2, 1, 68, 2, 1, 65, 2, 1, 62, 2, 1, 59, 2, 1, 56, 2, 1, 53, 2, 1, 50, 2, 1, 47, 2, 1, 44, 2, 1, 41, 2, 1, 38, 2, 1, 35, 2, 1, 32, 2, 1, 29, 2, 1, 26, 2, 1, 23, 2, 1, 20, 2, 1, 17, 2, 1, 14, 2, 1, 11, 2, 1, 8, 2, 1, 5, 2, 1, 2, 1, 0] },
    { args: [[35, 34, 34, 34, 34, 33, 33, 33, 33, 32, 32, 32, 32, 31, 31, 31, 31, 30, 30, 30, 30, 29, 29, 29, 29, 28, 28, 28, 28, 27, 27, 27, 27, 26, 26, 26, 26, 25, 25, 25, 25, 24, 24, 24, 24, 23, 23, 23, 23, 22, 22, 22, 22, 21, 21, 21, 21, 20, 20, 20, 20, 19, 19, 19, 19, 18, 18, 18, 18, 17, 17, 17, 17, 16, 16, 16, 16, 15, 15, 15, 15, 14, 14, 14, 14, 13, 13, 13, 13, 12, 12, 12, 12, 11, 11, 11, 11, 10, 10, 10, 10, 9, 9, 9, 9, 8, 8, 8, 8, 7, 7, 7, 7, 6, 6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 3, 3, 3, 3, 2, 2, 36, 0]], expected: [131, 130, 129, 128, 127, 126, 125, 124, 123, 122, 121, 120, 119, 118, 117, 116, 115, 114, 113, 112, 111, 110, 109, 108, 107, 106, 105, 104, 103, 102, 101, 100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90, 89, 88, 87, 86, 85, 84, 83, 82, 81, 80, 79, 78, 77, 76, 75, 74, 73, 72, 71, 70, 69, 68, 67, 66, 65, 64, 63, 62, 61, 60, 59, 58, 57, 56, 55, 54, 53, 52, 51, 50, 49, 48, 47, 46, 45, 44, 43, 42, 41, 40, 39, 38, 37, 36, 35, 34, 33, 32, 31, 30, 29, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, 0] },
    { args: [[41, -40, 42, -41, 43]], expected: [2, 1, 2, 1, 0] },
    { args: [[-41, 40, -42, 41, -43]], expected: [1, 2, 1, 0, 0] },
    { args: [[58, 60, 57, 59, 56, 58]], expected: [1, 0, 1, 0, 1, 0] },
    { args: [COOLING], expected: daysUntilWarmer(COOLING) },
    { args: [LONG_WAIT], expected: daysUntilWarmer(LONG_WAIT) },
    { args: [SCRAMBLED], expected: daysUntilWarmer(SCRAMBLED) },
    { args: [CYCLES], expected: daysUntilWarmer(CYCLES) },
  ],
};
