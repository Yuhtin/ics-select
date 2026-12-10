import type { ProblemSeed } from './types';

// count integers: start, start + step, start + 2 * step, ...
const arith = (start: number, count: number, step: number): number[] => Array.from({ length: count }, (_, i) => start + i * step);

export const medianOfTwoSortedArrays: ProblemSeed = {
  slug: 'median-of-two-sorted-arrays',
  title: 'Median of Two Sorted Arrays',
  libraryItem: {
    title: 'LeetCode 4 — Median of Two Sorted Arrays',
    url: 'https://leetcode.com/problems/median-of-two-sorted-arrays/',
  },
  statement: `Duas estações meteorológicas mandaram suas leituras do dia, cada uma já em ordem crescente: \`nums1\` vem de uma estação e \`nums2\` da outra. Uma delas pode não ter mandado nada, mas pelo menos uma leitura chegou. Valores repetidos podem aparecer, dentro de uma lista ou nas duas.

Devolva a mediana de todas as leituras juntas. Para encontrá-la, imagine as duas listas fundidas em uma só, ainda em ordem:

- se o total de leituras é ímpar, a mediana é a leitura do meio;
- se é par, a mediana é a média das duas leituras do meio, e pode ter meio inteiro.

Com \`nums1 = [2, 9, 14]\` e \`nums2 = [5, 11]\`, a fusão é \`[2, 5, 9, 11, 14]\` e a mediana é \`9\`. Com \`[-4, 0, 6, 6]\` e \`[1, 3, 20, 25]\`, as leituras do meio da fusão são \`3\` e \`6\`, e a mediana é \`4.5\`.

A resposta é comparada pelo valor: devolver \`9\` ou \`9.0\` dá no mesmo. Nos limites abaixo a média de duas leituras é sempre exata em ponto flutuante, então não há arredondamento a temer.

## Restrições

- Cada lista tem de \`0\` a \`3000\` leituras, e as duas juntas têm pelo menos uma.
- Toda leitura é um inteiro de \`-5 · 10^6\` a \`5 · 10^6\`.
- Cada lista está em ordem crescente (não decrescente, quando há repetições).

## Para ir além

Fundir as listas e pegar o meio custa tempo proporcional ao total de leituras, e isso já resolve os casos daqui. O desafio é chegar ao tempo logarítmico no tamanho da lista menor, sem fundir nada: decida quantas leituras de cada lista ficam na metade de baixo da fusão e ajuste essa escolha com uma busca binária.`,
  functionName: 'find_median_sorted_arrays',
  params: [
    { name: 'nums1', type: 'list[int]' },
    { name: 'nums2', type: 'list[int]' },
  ],
  returnType: 'float',
  starterCode: `def find_median_sorted_arrays(nums1: list[int], nums2: list[int]) -> float:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'O jeito direto: percorra as duas listas ao mesmo tempo com um índice em cada uma, sempre avançando na que tem a leitura menor, como na etapa de junção de um merge sort. Você só precisa andar até o meio do total.',
    'Cuidado com o total par: a mediana é uma média e pode terminar em meio. Use a divisão comum, não a divisão inteira, que arredonda para baixo e erra quando a soma dos dois valores do meio é ímpar.',
    'Para o tempo logarítmico, pense na metade de baixo da fusão como alguns elementos do começo da primeira lista mais alguns do começo da segunda. Escolher quantos vêm da primeira já determina quantos vêm da segunda, porque a metade tem tamanho fixo.',
    'Uma escolha está certa quando o último elemento que entrou de cada lista não passa do primeiro que ficou de fora da outra. Se o da primeira lista passou, pegue menos elementos dela; se o da segunda passou, pegue mais. Faça a busca sobre a lista menor e trate as pontas vazias como menos infinito e mais infinito.',
  ],
  solutionCode: `def find_median_sorted_arrays(nums1: list[int], nums2: list[int]) -> float:
    # Binary search on the shorter list.
    if len(nums1) > len(nums2):
        nums1, nums2 = nums2, nums1
    m, n = len(nums1), len(nums2)
    half = (m + n + 1) // 2
    low, high = 0, m
    while True:
        # cut1 elements of nums1 and cut2 elements of nums2 go to the left half.
        cut1 = (low + high) // 2
        cut2 = half - cut1
        left1 = nums1[cut1 - 1] if cut1 > 0 else None
        right1 = nums1[cut1] if cut1 < m else None
        left2 = nums2[cut2 - 1] if cut2 > 0 else None
        right2 = nums2[cut2] if cut2 < n else None
        if left1 is not None and right2 is not None and left1 > right2:
            high = cut1 - 1
        elif left2 is not None and right1 is not None and left2 > right1:
            low = cut1 + 1
        else:
            break
    left_max = max(v for v in (left1, left2) if v is not None)
    if (m + n) % 2 == 1:
        return float(left_max)
    right_min = min(v for v in (right1, right2) if v is not None)
    return (left_max + right_min) / 2
`,
  solutionExplanation: `A solução nunca funde as listas. Ela procura um corte: \`cut1\` elementos do começo de \`nums1\` e \`cut2\` do começo de \`nums2\` formam a metade de baixo da fusão, com \`cut1 + cut2 = half\`, em que \`half\` é metade do total arredondada para cima. Assim, quando o total é ímpar, a metade de baixo leva a leitura do meio.

O corte é válido quando tudo o que ficou embaixo não passa de nada que ficou em cima. Como cada lista está em ordem, basta comparar os vizinhos do corte em lista trocada: \`left1 <= right2\` e \`left2 <= right1\`. Um lado sem elemento (corte na ponta de uma lista) não impõe condição, e é isso que os testes com \`None\` fazem.

Se \`left1 > right2\`, \`nums1\` contribuiu demais e o corte nela precisa diminuir; se \`left2 > right1\`, precisa aumentar. Essa monotonia permite uma busca binária sobre \`cut1\` de \`0\` até \`m\`. A troca no início garante que \`nums1\` é a lista menor, o que mantém \`cut2\` dentro de \`nums2\` em toda escolha de \`cut1\`.

Achado o corte, o maior elemento de baixo é a mediana quando o total é ímpar. Quando é par, a mediana é a média dele com o menor elemento de cima. Com leituras de módulo até \`5 · 10^6\`, a soma cabe com folga em um double e a divisão por \`2\` é exata.

Tempo \`O(log(min(m, n)))\`: cada passo descarta metade dos cortes possíveis da lista menor. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[2, 9, 14], [5, 11]], expected: 9 },
    { args: [[-4, 0, 6, 6], [1, 3, 20, 25]], expected: 4.5 },
    { args: [[], [7]], expected: 7 },
  ],
  battery: [
    // one list empty
    { args: [[0], []], expected: 0 },
    { args: [[], [0]], expected: 0 },
    { args: [[-1], []], expected: -1 },
    { args: [[], [-1]], expected: -1 },
    { args: [[1000000], []], expected: 1000000 },
    { args: [[], [1000000]], expected: 1000000 },
    { args: [[-1000000], []], expected: -1000000 },
    { args: [[], [-1000000]], expected: -1000000 },
    { args: [[3, 8], []], expected: 5.5 },
    { args: [[], [3, 8]], expected: 5.5 },
    { args: [[3, 4], []], expected: 3.5 },
    { args: [[], [3, 4]], expected: 3.5 },
    { args: [[-5, -2], []], expected: -3.5 },
    { args: [[], [-5, -2]], expected: -3.5 },
    { args: [[1, 1], []], expected: 1 },
    { args: [[], [1, 1]], expected: 1 },
    { args: [[2, 4, 9], []], expected: 4 },
    { args: [[], [2, 4, 9]], expected: 4 },
    { args: [[-7, -7, 0, 12], []], expected: -3.5 },
    { args: [[], [-7, -7, 0, 12]], expected: -3.5 },
    { args: [[1, 2, 3, 4, 5, 6], []], expected: 3.5 },
    { args: [[], [1, 2, 3, 4, 5, 6]], expected: 3.5 },
    { args: [[0, 0, 0, 1], []], expected: 0 },
    { args: [[], [0, 0, 0, 1]], expected: 0 },
    { args: [[-1000000, 1000000], []], expected: 0 },
    { args: [[], [-1000000, 999999]], expected: -0.5 },
    { args: [[999999, 1000000], []], expected: 999999.5 },
    { args: [[], [-1000000, -999999]], expected: -999999.5 },
    // one value in each list
    { args: [[1], [2]], expected: 1.5 },
    { args: [[2], [1]], expected: 1.5 },
    { args: [[5], [5]], expected: 5 },
    { args: [[-3], [4]], expected: 0.5 },
    { args: [[0], [-1]], expected: -0.5 },
    { args: [[-1000000], [1000000]], expected: 0 },
    { args: [[1000000], [999999]], expected: 999999.5 },
    { args: [[-1000000], [-999999]], expected: -999999.5 },
    { args: [[0], [0]], expected: 0 },
    // every value of one list below every value of the other
    { args: [[1, 2, 3], [10, 11, 12]], expected: 6.5 },
    { args: [[10, 11, 12], [1, 2, 3]], expected: 6.5 },
    { args: [[1, 2], [5, 6, 7, 8, 9]], expected: 6 },
    { args: [[5, 6, 7, 8, 9], [1, 2]], expected: 6 },
    { args: [[1], [2, 3, 4, 5]], expected: 3 },
    { args: [[6], [2, 3, 4, 5]], expected: 4 },
    { args: [[2, 3, 4, 5], [1]], expected: 3 },
    { args: [[2, 3, 4, 5], [6]], expected: 4 },
    { args: [[1, 2, 3, 4], [5]], expected: 3 },
    { args: [[-9, -8], [-3, 0, 4]], expected: -3 },
    { args: [[100, 200, 300, 400], [1, 2, 3]], expected: 100 },
    { args: [[1, 2, 3, 4, 5, 6, 7], [8]], expected: 4.5 },
    // interleaved values
    { args: [[1, 3, 5, 7], [2, 4, 6, 8]], expected: 4.5 },
    { args: [[2, 4, 6, 8], [1, 3, 5, 7]], expected: 4.5 },
    { args: [[1, 3, 5], [2, 4, 6, 8]], expected: 4 },
    { args: [[1, 4, 7, 10, 13], [2, 3]], expected: 4 },
    { args: [[-10, -5, 0, 5, 10], [-7, -3, 3, 7]], expected: 0 },
    { args: [[0, 10, 20], [5, 15]], expected: 10 },
    { args: [[1, 9], [2, 3, 4, 5, 6, 7, 8]], expected: 5 },
    { args: [[4, 5], [1, 2, 3, 6, 7, 8]], expected: 4.5 },
    { args: [[3, 4], [1, 2, 5, 6]], expected: 3.5 },
    { args: [[1, 2, 5, 6], [3, 4]], expected: 3.5 },
    { args: [[1, 6], [2, 3, 4, 5]], expected: 3.5 },
    { args: [[2, 3, 4, 5], [1, 6]], expected: 3.5 },
    // repeated values
    { args: [[1, 1, 1], [1, 1]], expected: 1 },
    { args: [[2, 2], [2, 2]], expected: 2 },
    { args: [[1, 2, 2, 2], [2, 3]], expected: 2 },
    { args: [[5, 5, 5, 9], [5]], expected: 5 },
    { args: [[0, 0], [0, 0, 1]], expected: 0 },
    { args: [[1, 1, 2, 3], [1, 1, 1, 4]], expected: 1 },
    { args: [[-2, -2, -2], [3, 3, 3]], expected: 0.5 },
    { args: [[7, 7, 7, 7], [1, 2, 8, 9]], expected: 7 },
    { args: [[3, 3], [1, 3, 3, 5]], expected: 3 },
    // the two middle values are odd and even, or both odd: the average has a half
    { args: [[1, 2], [3]], expected: 2 },
    { args: [[0, 1], []], expected: 0.5 },
    { args: [[-3, -2], []], expected: -2.5 },
    { args: [[-1], [0]], expected: -0.5 },
    { args: [[-2, 5, 8], [-1]], expected: 2 },
    { args: [[-5], [-2, 0, 4]], expected: -1 },
    { args: [[999998, 999999], [1000000, 1000000]], expected: 999999.5 },
    { args: [[-1000000, -1000000], [-999999, -999999]], expected: -999999.5 },
    { args: [[-1000000, 1000000], [-999999, 999999]], expected: 0 },
    { args: [[1], [2, 3, 4]], expected: 2.5 },
    { args: [[-1, 0, 1, 2], []], expected: 0.5 },
    { args: [[-7, -4, -1, 2], [-6]], expected: -4 },
    // the extreme values allowed
    { args: [[-5000000], [5000000]], expected: 0 },
    { args: [[4999999, 5000000], []], expected: 4999999.5 },
    { args: [[], [-5000000, -4999999]], expected: -4999999.5 },
    { args: [[-5000000, -5000000, 5000000], [5000000]], expected: 0 },
    { args: [[5000000], [-5000000, 4999999]], expected: 4999999 },
    { args: [[-4999999], [5000000, 5000000, 5000000]], expected: 5000000 },
    // lists of very different sizes
    { args: [[50], [0, 7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98]], expected: 49.5 },
    { args: [[0, 7, 14, 21, 28, 35, 42, 49, 56, 63, 70, 77, 84, 91, 98], [50]], expected: 49.5 },
    { args: [[-1000000], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39]], expected: 19.5 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39], [1000000]], expected: 20.5 },
    { args: [[20], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39]], expected: 20 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40], [20]], expected: 20 },
    { args: [[0, 1000000], [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30]], expected: 20 },
    { args: [[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30], [-1000000, 0]], expected: 19 },
    // every pair of lists with values from 1 to 4, sizes up to 3 each, sampled
    { args: [[3, 3], [4, 4, 4]], expected: 4 },
    { args: [[4, 4, 4], [2]], expected: 4 },
    { args: [[2, 4], [4]], expected: 4 },
    { args: [[3, 4, 4], [3, 3]], expected: 3 },
    { args: [[1, 3, 3], [3, 3, 3]], expected: 3 },
    { args: [[4, 4], [1, 4]], expected: 4 },
    { args: [[1, 1], [1]], expected: 1 },
    { args: [[3], [1, 1, 3]], expected: 2 },
    { args: [[1], [3]], expected: 2 },
    { args: [[4, 4, 4], [3, 4]], expected: 4 },
    { args: [[2, 4, 4], [1, 1, 2]], expected: 2 },
    { args: [[2, 2, 4], [1]], expected: 2 },
    { args: [[2], [1, 2, 4]], expected: 2 },
    { args: [[2, 4], [2, 2, 2]], expected: 2 },
    { args: [[2, 2, 4], [1, 1, 2]], expected: 2 },
    { args: [[2, 3, 3], [2, 4, 4]], expected: 3 },
    { args: [[2, 2, 3], [1, 4]], expected: 2 },
    { args: [[1, 2, 3], [3]], expected: 2.5 },
    { args: [[1, 2], [1, 4, 4]], expected: 2 },
    { args: [[3, 4], [2]], expected: 3 },
    { args: [[2, 2, 4], []], expected: 2 },
    { args: [[2, 3], [2, 4, 4]], expected: 3 },
    { args: [[4], [3]], expected: 3.5 },
    { args: [[1, 4, 4], []], expected: 4 },
    { args: [[1, 1, 4], [1]], expected: 1 },
    { args: [[1, 4], [2, 2, 4]], expected: 2 },
    { args: [[1, 1], [2, 3, 3]], expected: 2 },
    { args: [[1, 1, 2], [1, 1]], expected: 1 },
    { args: [[2, 2, 4], [2]], expected: 2 },
    { args: [[2, 3, 3], [3, 4]], expected: 3 },
    { args: [[1, 4], []], expected: 2.5 },
    { args: [[1, 2, 4], [3, 3]], expected: 3 },
    { args: [[3, 3, 4], [1, 1]], expected: 3 },
    { args: [[2, 2, 2], [2, 2, 4]], expected: 2 },
    { args: [[4, 4], [1, 2, 3]], expected: 3 },
    { args: [[1, 3], [1, 1, 1]], expected: 1 },
    { args: [[4, 4], [1, 1, 3]], expected: 3 },
    { args: [[1, 3, 3], [1, 2, 3]], expected: 2.5 },
    { args: [[1, 3, 3], [2]], expected: 2.5 },
    { args: [[2, 3, 4], [3, 3, 4]], expected: 3 },
    { args: [[3, 3, 4], [3]], expected: 3 },
    { args: [[], [1, 1, 1]], expected: 1 },
    { args: [[2, 3, 3], [2]], expected: 2.5 },
    { args: [[3, 3, 4], [1, 3, 4]], expected: 3 },
    { args: [[1, 1, 2], [2, 2]], expected: 2 },
    { args: [[2, 2, 2], [3, 3, 4]], expected: 2.5 },
    { args: [[1, 4], [2, 4, 4]], expected: 4 },
    { args: [[1, 1, 2], [1, 1, 4]], expected: 1 },
    { args: [[1, 1, 3], [1, 1, 4]], expected: 1 },
    { args: [[2, 2, 3], [3]], expected: 2.5 },
    { args: [[1, 1, 3], [3, 4, 4]], expected: 3 },
    { args: [[1, 2, 3], [1, 1, 1]], expected: 1 },
    { args: [[1, 1], [1, 2, 4]], expected: 1 },
    { args: [[3, 3], [2, 3, 3]], expected: 3 },
    { args: [[1, 3, 3], []], expected: 3 },
    { args: [[4], [2, 2]], expected: 2 },
    { args: [[4], [2, 2, 4]], expected: 3 },
    { args: [[1], [1, 1, 1]], expected: 1 },
    { args: [[1, 2, 4], [1, 1, 4]], expected: 1.5 },
    { args: [[1, 3, 3], [3]], expected: 3 },
    { args: [[2, 2, 3], [3, 4, 4]], expected: 3 },
    { args: [[2, 3, 3], [2, 2, 2]], expected: 2 },
    { args: [[1, 3, 3], [1, 1, 2]], expected: 1.5 },
    { args: [[1, 3, 3], [3, 4]], expected: 3 },
    { args: [[3, 3], [1, 4]], expected: 3 },
    { args: [[1, 4], [3, 3, 3]], expected: 3 },
    { args: [[1, 1, 2], [1, 1, 2]], expected: 1 },
    { args: [[2, 2], [2, 2, 3]], expected: 2 },
    { args: [[1, 1, 4], [4, 4, 4]], expected: 4 },
    { args: [[1, 2, 3], [2]], expected: 2 },
    { args: [[1, 3], [2, 2, 4]], expected: 2 },
    { args: [[2, 2, 2], [2, 2]], expected: 2 },
    { args: [[1, 1, 4], [1, 3, 4]], expected: 2 },
    { args: [[4, 4, 4], [1, 1, 2]], expected: 3 },
    { args: [[1, 1, 4], [1, 3]], expected: 1 },
    { args: [[2, 4, 4], [4, 4, 4]], expected: 4 },
    { args: [[2, 2], [1, 1, 3]], expected: 2 },
    { args: [[1, 1, 4], [3, 4]], expected: 3 },
    { args: [[2, 3], [3]], expected: 3 },
    { args: [[2], [2, 2, 4]], expected: 2 },
    { args: [[3, 3], [1, 2, 2]], expected: 2 },
    { args: [[1, 2, 4], [1]], expected: 1.5 },
    { args: [[3, 4, 4], [1, 3, 4]], expected: 3.5 },
    { args: [[3, 4], [1, 1, 3]], expected: 3 },
    { args: [[1, 3], [2, 4]], expected: 2.5 },
    { args: [[1, 2, 3], [2, 2]], expected: 2 },
    { args: [[1, 2], [4, 4, 4]], expected: 4 },
    { args: [[2, 2, 4], [4]], expected: 3 },
    { args: [[1, 2, 3], [3, 3, 3]], expected: 3 },
    { args: [[4], [1, 4]], expected: 4 },
    { args: [[2, 2, 2], [3, 3]], expected: 2 },
    { args: [[4], [2, 4, 4]], expected: 4 },
    { args: [[2, 2, 2], [2]], expected: 2 },
    { args: [[1, 2, 2], [2, 3]], expected: 2 },
    { args: [[4], []], expected: 4 },
    { args: [[1, 1, 4], [3, 3]], expected: 3 },
    { args: [[2, 2, 3], [4]], expected: 2.5 },
    { args: [[1, 1, 4], [2, 2]], expected: 2 },
    { args: [[3, 4], [4, 4]], expected: 4 },
    { args: [[1, 1, 1], [3, 3, 3]], expected: 2 },
    { args: [[4], [1, 2, 3]], expected: 2.5 },
    { args: [[2, 3, 4], [1]], expected: 2.5 },
    { args: [[1, 4], [1, 3, 4]], expected: 3 },
    { args: [[1, 2, 2], [1, 2, 3]], expected: 2 },
    { args: [[2, 3, 3], [3]], expected: 3 },
    { args: [[2, 3], [2, 3]], expected: 2.5 },
    { args: [[4, 4], [1, 3, 4]], expected: 4 },
    { args: [[2, 4, 4], [3, 3]], expected: 3 },
    { args: [[1, 1], [1, 1, 2]], expected: 1 },
    { args: [[3, 3, 4], [1, 4, 4]], expected: 3.5 },
    { args: [[], [1, 2, 3]], expected: 2 },
    { args: [[2, 2, 4], [1, 1]], expected: 2 },
    { args: [[4], [3, 3]], expected: 3 },
    { args: [[1, 2, 3], [1, 3, 3]], expected: 2.5 },
    { args: [[1, 2], [1, 1, 4]], expected: 1 },
    { args: [[2, 2, 4], [1, 4]], expected: 2 },
    { args: [[2, 2, 3], [3, 4]], expected: 3 },
    { args: [[2, 2, 4], [3]], expected: 2.5 },
    // random sorted lists
    { args: [[-914243, -884090, -875556, -869538, -761726, -686182, -646273, -565394, -563967, -110908, 29004, 145527, 221937, 248927, 271959, 419409, 545855, 922102], [-925397, -477687, -325907]], expected: -477687 },
    { args: [[-162, 334, 584], [-925, -590, -587, -552, -505, -491, -160, -138, -124, -102, -92, -22, 7, 325, 701, 821]], expected: -124 },
    { args: [[-46, -46, -19, -18, -18, 17], [-44, -36, -32, -24, -21, -17, -10, -9, 1, 3, 22, 22, 33, 33, 48]], expected: -17 },
    { args: [[-4, -4, -3, -2, -2, -1, -1, -1, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 4, 5, 5, 5, 5, 5], [-5, -5, -5, -5, -3, -3, -3, -2, -2, -2, -1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5]], expected: 1 },
    { args: [[-888011, -533729, -200808, 154709, 614323, 642006, 698425, 841043], [-577069, 842783, 994304]], expected: 614323 },
    { args: [[151, 584, 606, 676, 826], [-946, -930, -916, -839, -837, -769, -716, -474, -258, -100, -35, 1, 78, 148, 217, 245, 424, 572, 585, 770, 874]], expected: 113 },
    { args: [[-847, -826, -580, -522, -363, -290, -220, -205, -71, 112, 553, 612, 694, 715, 965, 1000], []], expected: -138 },
    { args: [[-4, -4, -4, -2, -1, 0, 1, 1, 1, 2, 2, 3, 4, 5, 5], [-4, -3, -3, -3, -3, -1, 0, 0, 0, 2, 3, 3]], expected: 0 },
    { args: [[], [-50, -50, -41, -36, -35, -27, -21, -19, -13, -11, -5, 2, 11, 12, 16, 17, 19, 26, 30, 32, 41, 48, 50]], expected: 2 },
    { args: [[-712, -485, -375, -198, -98, -95, -44, 37, 114, 163, 222, 255, 264, 579, 602, 611, 776, 861, 866, 869, 918], [-259]], expected: 192.5 },
    { args: [[-41, -40, -39, -32, -28, -28, -25, -14, -8, -6, -3, 1, 5, 23, 27, 29, 29, 32, 33, 36, 36], [-48, -48, -39, -28, -12, -9, -3, 17, 27, 46]], expected: -6 },
    { args: [[-4, -4, -3, -3, -3, -2, -2, -2, -2, -1, -1, 0, 0, 1, 2, 2, 2, 4, 4, 4, 4, 5, 5, 5, 5], [-1, 0, 1, 1, 1, 2, 2, 3, 3, 3, 5]], expected: 1 },
    { args: [[-943, -862, -681, -624, -254, -205, -173, -62, -61, 47, 106, 149, 259, 276, 419, 691, 837, 947], []], expected: -7 },
    { args: [[-865, -859, -813, -729, -696, -546, -512, -472, -388, -24, -10, 236, 310, 547, 593, 827, 864, 892, 901, 941], [-904, -666, -186, 102, 120, 191, 271, 394, 460, 618, 964]], expected: 120 },
    { args: [[-46, -40, -38, -35, -30, -24, -10, 46], []], expected: -32.5 },
    { args: [[-695, -648, 248, 293, 341, 437, 497, 823], [-151]], expected: 293 },
    { args: [[-5, 0, 3, 3], [-4, -3, -3, -3, -3, -3, -2, -1, -1, -1, 0, 1, 1, 1, 1, 1, 2, 3, 3, 3, 3, 5]], expected: 0.5 },
    { args: [[-1], [-5, -5, -5, -4, -4, -3, -3, -2, -2, -1, 3, 4, 5]], expected: -2.5 },
    { args: [[-37, -28, -26, -7, -5, -2, 7, 10, 17, 25, 29, 37, 39, 40, 43], [-46, -40, -37, -23, -20, -18, -11, -11, -10, -7, 2, 11, 24, 25, 26, 30, 30, 32, 34, 34, 44, 50]], expected: 10 },
    { args: [[-921, -912, -854, -834, -638, -589, -489, -312, -277, -25, 20, 63, 79, 117, 224, 384, 456, 461, 600, 694, 901, 956], [232]], expected: 63 },
    { args: [[-761, 39, 693, 820], [-999, -979, -963, -930, -854, -704, -564, -537, -439, -264, -21, 43, 274, 276, 428, 501, 689, 718, 728, 823, 954, 993]], expected: 41 },
    { args: [[-390, -205, -176, 238, 294, 670, 756], [-964, -931, -870, -646, -642, -575, -561, -421, -389, -341, -156, -105, 11, 42, 45, 146, 414, 440, 442, 544, 615, 766, 996]], expected: -47 },
    { args: [[-570, -476, -428, -343, -322, -167, -162, 269, 285, 536, 547, 724, 860, 899, 945], [-939, -823, -729, -461, -412, -175, 46, 247, 255, 313, 383, 552, 872]], expected: 146.5 },
    { args: [[-39, -23, -23, -18, 13, 29, 32, 35, 39, 47], [-36, 32]], expected: 21 },
    { args: [[-803891, -800089, -760917, -650889, -572738, -487958, 88583, 195535, 672563, 768417], []], expected: -530348 },
    { args: [[-47, -41, -28, -27, 34, 41, 45, 45, 46, 48], [-46, -24, -17, -9, -8, 25, 30, 36, 44]], expected: 25 },
    { args: [[-899, -891, -883, -787, -672, -668, -649, -560, -464, 11, 368, 372, 378, 401, 442, 547, 726, 734, 850, 886, 902, 924, 948, 958], [-926, -923, -718, -592, -338, -259, -197, -169, -120, -20, 15, 107, 118, 231, 523, 553, 633, 717, 881]], expected: 107 },
    { args: [[-551, -513, -393, -256, 175], [-602, 279, 772, 923]], expected: -256 },
    { args: [[-955546, -943472, -765391, -753003, -611941, -600210, -599157, -554124, -529175, -377414, -325523, -269701, -237309, 120928, 123180, 447017, 484952, 533620, 731016, 968037, 980466], [-913272, -656623, -357784, -176186, 42978, 134673, 508284, 678501, 682265, 973775, 993689]], expected: -206747.5 },
    { args: [[-987729, -264658, -253574, -63811], [-937579, -759033, -714165, -556508, -122512, -61647, 463768, 502144, 535620, 558848, 643545, 935176]], expected: -93161.5 },
    { args: [[-5, -4, -3, -3, -2, 2, 3, 4, 4, 5], [-5, -5, -2, 0, 1, 1, 4, 4, 5]], expected: 1 },
    { args: [[-3, -3, -1, 4], [-5, -3, -2, -1, 0, 0, 0, 0, 0, 1, 3, 3, 3, 3, 4, 4, 5, 5, 5]], expected: 0 },
    { args: [[-41, -35, 10, 13], [-44, -33, -32, -30, -25, 18, 20, 26, 26, 30, 41]], expected: 10 },
    { args: [[-5, -3, -3, -2, -1, -1, -1, 2, 3, 4, 4], [2, 5]], expected: -1 },
    { args: [[-5, -5, -5, -4, -4, -4, -4, -3, -3, -2, -2, -2, -2, -1, -1, 0, 0, 1, 1, 1, 3, 4, 5, 5], [-5, -5, -4, -4, -1, 1, 3, 3, 3]], expected: -2 },
    { args: [[-874, -873, -868, -723, -715, -655, -591, -107, 45, 124, 290, 367, 412, 417, 825, 974], [-990, -856, -787, -758, -728, -433, -336, -305, 51, 59, 187, 198, 202, 232, 276, 313, 361, 560, 956, 976]], expected: 55 },
    { args: [[-377, -130, 116, 318, 585], [214]], expected: 165 },
    { args: [[-29, -19, -4, 7, 8, 11, 17, 18, 24, 29, 33], [-47, -30, -30, -26, -24, -17, -12, -12, -10, -10, -8, 7, 18, 19, 21, 22, 23, 24, 25, 26, 37, 39, 40, 42]], expected: 11 },
    { args: [[-801, -661, -603, -523, -449, -355, -328, -246, 305, 359, 633, 708, 762, 768, 837], [-995, -989, -933, -905, -804, -639, -635, -544, -365, -97, 67, 138, 341, 400, 775, 794, 878, 931, 996]], expected: -171.5 },
    { args: [[-492915, -189589, -93361, -74193, 326557, 535474, 989330], [-990127, -908476, -883817, -813260, -798412, -612648, -390474, -279212, -147743, 64927, 658242]], expected: -234400.5 },
    { args: [[-4779981, -4513374, -4130047, -3289154, -3100720, -2368472, -1363878, -863195, -821590, -816925, 1015227, 1237657, 1388057, 1847638, 2811851, 2869672, 3892593, 4122793, 4629135], [-3793186, -2874340, -2671870, -2322286, -1945278, -311064, 1533673, 2463104]], expected: -821590 },
    { args: [[-4910861, -2217391, -1485906, -1384826], []], expected: -1851648.5 },
    { args: [[-1952106, -1663191, -1564370, 262196, 4046668], [-4638112, -2555528, -2215720, -1696918, -573971, 12845, 1059761, 1429423, 1960979]], expected: -1069170.5 },
    { args: [[55966, 4833818], [-4943241, -3892328, -1900020, 134906, 200231, 298129, 668968, 961806, 3065565, 4998867]], expected: 249180 },
    { args: [[-4847690, -4696878, -4616380, -4216050, -4043684, -2045196, -701983, 1000271, 1143556, 1314363, 1782929, 2026755, 2597096, 4211797, 4705935], [-3187174, -3003167, -1964675, -1702914, -871349, -790698, -36229, 777768, 952442, 1162224, 2754519, 2765330, 3598256, 3803035, 4894587]], expected: 865105 },
    { args: [[-3470256], [-3455266, -2513690, -2022418, -1502230, -374918, 136698, 242047, 315021, 703574, 716677, 1083846, 3604699, 4145999]], expected: 189372.5 },
    { args: [[-4466041, -4451030, -4185430, -4065388, -3641747, -2809369, -2772372, -2556751, -2502409, -2289986, -1526112, -1018153, -802192, 189252, 606698, 768558, 1809671, 1942788, 2075913, 2644791, 3116712, 3280633, 3951160, 4463148, 4964998], [-3211036, -2167656]], expected: -1018153 },
    { args: [[-4013993, -2631017, -2496079, -2159787, -402447, -53860, 330159, 2057265, 2602677, 2609138, 3036998, 3189948, 3760967], [-3111551, -2542032, -1990231, -1978083, -117451, 678731, 1325022, 1774462, 2886647, 3377240, 3921315]], expected: 504445 },
    { args: [[-431395, 3643267], [-4424231, -3941211, -556413, -288085, -69981, 128779, 705484, 967635, 1062048, 1097373, 3148445, 3435995, 4195600, 4383737, 4856351]], expected: 967635 },
    { args: [[-4805709, -2106383, -794082, -408326, -405130, -154296, 467777, 609281, 797901, 836533, 872783, 982262, 1111515, 1852973, 2546124, 2766827, 2957498, 3394465, 4176984, 4741872], [-2620015, -2212087, -1667153, 3692937, 3880852]], expected: 836533 },
    { args: [arith(0, 3_000, 2), arith(1, 3_000, 2)], expected: 2999.5 },
    { args: [arith(-1_000_000, 3_000, 1), arith(997_001, 3_000, 1)], expected: 0 },
    { args: [arith(5, 3_000, 0), arith(-1_000_000, 2_999, 667)], expected: 5 },
    { args: [[], arith(-1_500, 3_000, 1)], expected: -0.5 },
    { args: [arith(-999_999, 3_000, 666), [17]], expected: -999 },
    { args: [[1_000_000], arith(1, 2_999, 3)], expected: 4499.5 },
  ],
};
