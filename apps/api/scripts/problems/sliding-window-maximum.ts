import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function windowMaxima(nums: number[], k: number): number[] {
  const at = (i: number): number => nums[i] ?? 0;
  // Indices still able to be the maximum of a window, from `head` on.
  const candidates: number[] = [];
  let head = 0;
  const out: number[] = [];
  for (let i = 0; i < nums.length; i += 1) {
    while (candidates.length > head && at(candidates[candidates.length - 1] ?? 0) <= at(i)) candidates.pop();
    candidates.push(i);
    if ((candidates[head] ?? 0) <= i - k) head += 1;
    if (i >= k - 1) out.push(at(candidates[head] ?? 0));
  }
  return out;
}

// 9 * 10^4 readings. The first 2 * 10^4 go down one by one from 10^5; the rest
// are single digits, in ten long steps from 9 down to 0.
const DESCENT: number[] = Array.from({ length: 90_000 }, (_, i) =>
  i < 20_000 ? 100_000 - i : 9 - Math.floor((i - 20_000) / 7_000),
);

// 4000 scrambled readings from -10^5 to 10^5.
const SCRAMBLED: number[] = (() => {
  let seed = 239;
  return Array.from({ length: 4_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return (seed % 200_001) - 100_000;
  });
})();

// 2000 readings going up three by three.
const CLIMB: number[] = Array.from({ length: 2_000 }, (_, i) => 3 * i - 3_000);

export const slidingWindowMaximum: ProblemSeed = {
  slug: 'sliding-window-maximum',
  title: 'Sliding Window Maximum',
  libraryItem: {
    title: 'LeetCode 239 — Sliding Window Maximum',
    url: 'https://leetcode.com/problems/sliding-window-maximum/',
  },
  statement: `A lista \`nums\` guarda leituras de um sensor, na ordem em que foram feitas. Um painel mostra sempre \`k\` leituras seguidas: começa nas \`k\` primeiras e, a cada passo, anda uma posição para a direita, deixando de mostrar a mais antiga e passando a mostrar a seguinte.

Para cada posição do painel, da primeira até a que mostra as \`k\` últimas leituras, descubra a maior leitura visível.

Devolva a lista dessas leituras máximas, na ordem das posições do painel. Como o painel passa por \`len(nums) - k + 1\` posições, a resposta tem esse tamanho. Com \`k\` igual ao tamanho de \`nums\`, ela tem um número só.

## Restrições

- \`1 <= k <= len(nums) <= 9 * 10^4\`
- \`-10^5 <= nums[i] <= 10^5\`

## Para ir além

Procurar a maior leitura do zero em cada posição do painel custa \`O(n * k)\`. Quando o painel anda um passo, quase tudo o que ele mostra continua igual. Que informação vale guardar de um passo para o outro para chegar a \`O(n)\` no total?`,
  functionName: 'max_sliding_window',
  params: [
    { name: 'nums', type: 'list[int]' },
    { name: 'k', type: 'int' },
  ],
  returnType: 'list[int]',
  starterCode: `def max_sliding_window(nums: list[int], k: int) -> list[int]:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Guardar só a maior leitura da janela não basta: quando ela sai, você precisa saber quem assume, e isso pode ser qualquer uma das que ficaram.',
    'Uma leitura que tem à direita dela, ainda na janela, outra maior ou igual nunca mais será a máxima: a outra sai da janela depois dela. Leituras assim podem ser descartadas na hora em que a maior chega.',
    'O que sobra depois desses descartes é uma fila de candidatas em ordem decrescente de valor, da mais antiga para a mais nova. A máxima da janela é sempre a primeira da fila. Guarde os índices, não os valores: é pelo índice que você sabe quando a primeira saiu da janela.',
  ],
  solutionCode: `from collections import deque


def max_sliding_window(nums: list[int], k: int) -> list[int]:
    candidates = deque()
    result = []
    for i, value in enumerate(nums):
        while candidates and nums[candidates[-1]] <= value:
            candidates.pop()
        candidates.append(i)
        if candidates[0] <= i - k:
            candidates.popleft()
        if i >= k - 1:
            result.append(nums[candidates[0]])
    return result
`,
  solutionExplanation: `A fila \`candidates\` guarda índices de leituras que ainda podem vir a ser a máxima de alguma janela. Ela obedece a duas regras: os índices estão em ordem crescente e os valores correspondentes estão em ordem estritamente decrescente.

Quando chega a leitura \`i\`, toda candidata do fim da fila com valor menor ou igual é removida. Ela é mais antiga que \`i\` e não é maior: em qualquer janela futura que a contenha, \`i\` também está, então ela nunca mais é a máxima. Depois disso \`i\` entra no fim, e as duas regras continuam valendo.

A frente da fila é o índice da maior leitura entre as que restaram. Falta só conferir se ela ainda está na janela, que agora cobre os índices de \`i - k + 1\` a \`i\`. Como a janela anda um passo por vez, no máximo um índice vence a cada passo, e ele só pode ser o da frente; por isso basta um \`if\`.

A partir de \`i = k - 1\` a janela está completa e a leitura da frente da fila vai para a resposta.

Guardar índices em vez de valores resolve os empates sem cuidado extra: duas leituras iguais têm índices diferentes, e sempre se sabe qual delas saiu da janela.

Tempo \`O(n)\`: cada índice entra na fila uma vez e sai no máximo uma vez, então o \`while\` faz no máximo \`n\` remoções ao longo de toda a execução. Espaço \`O(k)\` para a fila, fora a resposta.`,
  examples: [
    { args: [[4, 2, 7, 1, 5], 2], expected: [4, 7, 7, 5] },
    { args: [[9, 3, 3, 8, 2, 6], 3], expected: [9, 8, 8, 8] },
    { args: [[-5, -2, -9], 3], expected: [-2] },
  ],
  battery: [
    { args: [[6], 1], expected: [6] },
    { args: [[-6], 1], expected: [-6] },
    { args: [[0], 1], expected: [0] },
    { args: [[3, 8], 1], expected: [3, 8] },
    { args: [[3, 8], 2], expected: [8] },
    { args: [[8, 3], 2], expected: [8] },
    { args: [[8, 3], 1], expected: [8, 3] },
    { args: [[5, 5], 1], expected: [5, 5] },
    { args: [[5, 5], 2], expected: [5] },
    { args: [[5, 5, 1], 2], expected: [5, 5] },
    { args: [[1, 5, 5], 2], expected: [5, 5] },
    { args: [[5, 1, 5], 2], expected: [5, 5] },
    { args: [[7, 4, 2], 2], expected: [7, 4] },
    { args: [[2, 4, 7], 2], expected: [4, 7] },
    { args: [[7, 4, 2], 3], expected: [7] },
    { args: [[7, 4, 2], 1], expected: [7, 4, 2] },
    { args: [[4, 1, 3, 2], 2], expected: [4, 3, 3] },
    { args: [[4, 3, 2, 1], 2], expected: [4, 3, 2] },
    { args: [[1, 2, 3, 4], 2], expected: [2, 3, 4] },
    { args: [[4, 3, 2, 1], 3], expected: [4, 3] },
    { args: [[1, 2, 3, 4], 3], expected: [3, 4] },
    { args: [[9, 1, 1, 1], 3], expected: [9, 1] },
    { args: [[9, 1, 1, 1], 2], expected: [9, 1, 1] },
    { args: [[1, 1, 1, 9], 3], expected: [1, 9] },
    { args: [[9, 8, 1, 1, 1], 2], expected: [9, 8, 1, 1] },
    { args: [[9, 1, 8, 1, 1, 1], 3], expected: [9, 8, 8, 1] },
    { args: [[6, 5, 4, 3, 2, 1], 3], expected: [6, 5, 4, 3] },
    { args: [[6, 5, 4, 3, 2, 1], 6], expected: [6] },
    { args: [[6, 5, 4, 3, 2, 1], 5], expected: [6, 5] },
    { args: [[1, 2, 3, 4, 5, 6], 4], expected: [4, 5, 6] },
    { args: [[3, 3, 3, 3], 2], expected: [3, 3, 3] },
    { args: [[3, 3, 3, 3], 4], expected: [3] },
    { args: [[2, 2, 1, 2, 2], 2], expected: [2, 2, 2, 2] },
    { args: [[5, 3, 5, 1, 1], 3], expected: [5, 5, 5] },
    { args: [[5, 3, 5, 1, 1, 0], 3], expected: [5, 5, 5, 1] },
    { args: [[-1, -2, -3], 2], expected: [-1, -2] },
    { args: [[-3, -2, -1], 2], expected: [-2, -1] },
    { args: [[-4, -4, -4], 2], expected: [-4, -4] },
    { args: [[-7, 3, -8, 2], 2], expected: [3, 3, 2] },
    { args: [[-9, 2, -9, -9], 2], expected: [2, 2, -9] },
    { args: [[0, -1, 0, -1], 2], expected: [0, 0, 0] },
    { args: [[-8, 5, -6, 4], 1], expected: [-8, 5, -6, 4] },
    { args: [[10, 9, 2], 2], expected: [10, 9] },
    { args: [[9, 10, 2, 100], 2], expected: [10, 10, 100] },
    { args: [[-2, -10, -3], 2], expected: [-2, -3] },
    { args: [[100000, -100000], 1], expected: [100000, -100000] },
    { args: [[100000, -100000], 2], expected: [100000] },
    { args: [[-100000, -100000, -100000], 2], expected: [-100000, -100000] },
    { args: [[-100000, 100000, -100000, 99999], 3], expected: [100000, 100000] },
    { args: [[1, 9, 2, 8, 3, 7, 4, 6, 5], 3], expected: [9, 9, 8, 8, 7, 7, 6] },
    { args: [[1, 9, 2, 8, 3, 7, 4, 6, 5], 4], expected: [9, 9, 8, 8, 7, 7] },
    { args: [[5, 6, 4, 7, 3, 8, 2, 9, 1], 3], expected: [6, 7, 7, 8, 8, 9, 9] },
    { args: [[8, 7, 6, 9, 5, 4, 3, 2, 1, 0], 4], expected: [9, 9, 9, 9, 5, 4, 3] },
    { args: [[4, 4, 5, 5, 4, 4, 3, 3, 2, 2], 2], expected: [4, 5, 5, 5, 4, 4, 3, 3, 2] },
    { args: [[4, 4, 5, 5, 4, 4, 3, 3, 2, 2], 3], expected: [5, 5, 5, 5, 4, 4, 3, 3] },
    { args: [[7, 2, 2, 7, 2, 2, 7, 2, 2], 3], expected: [7, 7, 7, 7, 7, 7, 7] },
    { args: [[7, 2, 2, 7, 2, 2, 7, 2, 2], 2], expected: [7, 2, 7, 7, 2, 7, 7, 2] },
    { args: [[1, 3, 2, 5, 4, 7, 6, 9, 8, 0], 5], expected: [5, 7, 7, 9, 9, 9] },
    { args: [[9, 0, 8, 0, 7, 0, 6, 0, 5, 0], 2], expected: [9, 8, 8, 7, 7, 6, 6, 5, 5] },
    { args: [[9, 0, 8, 0, 7, 0, 6, 0, 5, 0], 9], expected: [9, 8] },
    { args: [[2, 9, 9, 1, 1, 1, 9, 1], 3], expected: [9, 9, 9, 1, 9, 9] },
    { args: [[6, 6, 2, 1, 6, 1, 1, 1], 4], expected: [6, 6, 6, 6, 6] },
    { args: [DESCENT, 63_000], expected: windowMaxima(DESCENT, 63_000) },
    { args: [SCRAMBLED, 200], expected: windowMaxima(SCRAMBLED, 200) },
    { args: [CLIMB, 500], expected: windowMaxima(CLIMB, 500) },
  ],
};
