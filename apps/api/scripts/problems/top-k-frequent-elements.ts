import type { ProblemSeed } from './types';

export const topKFrequentElements: ProblemSeed = {
  slug: 'top-k-frequent-elements',
  title: 'Top K Frequent Elements',
  libraryItem: {
    title: 'LeetCode 347 — Top K Frequent Elements',
    url: 'https://leetcode.com/problems/top-k-frequent-elements/',
  },
  statement: `Você recebe uma lista de inteiros \`nums\` e um inteiro \`k\`. Descubra quais são os \`k\` valores que mais se repetem em \`nums\` e devolva esses valores em uma lista.

Cada valor aparece uma única vez na resposta, não importa quantas vezes ele ocorra em \`nums\`.

A ordem não importa: os \`k\` valores podem vir em qualquer ordem.

## Restrições

- \`1 <= len(nums) <= 10^5\`
- \`-10^4 <= nums[i] <= 10^4\`
- \`1 <= k <=\` quantidade de valores distintos em \`nums\`
- A resposta é única: não há empate entre o último valor que entra na resposta e o primeiro que fica de fora.

## Para ir além

Contar as ocorrências e ordenar os valores pela contagem custa \`O(n log n)\`. Consegue fazer melhor do que isso?`,
  functionName: 'top_k_frequent',
  params: [
    { name: 'nums', type: 'list[int]' },
    { name: 'k', type: 'int' },
  ],
  returnType: 'list[int]',
  starterCode: `def top_k_frequent(nums: list[int], k: int) -> list[int]:
    # Write your solution here
    pass
`,
  comparison: 'ANY_ORDER_OUTER',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Comece pelo que é certo: você precisa saber quantas vezes cada valor aparece. Um dicionário `valor -> contagem` resolve isso em uma passada.',
    'Com as contagens em mãos, ordenar os valores pela contagem já dá a resposta. Para evitar a ordenação: qual é a maior contagem possível em uma lista de `n` elementos?',
    'Nenhuma contagem passa de `n`. Crie `n + 1` listas, uma para cada contagem possível, e coloque cada valor na lista da contagem dele. Depois percorra da maior contagem para a menor até juntar `k` valores.',
  ],
  solutionCode: `def top_k_frequent(nums: list[int], k: int) -> list[int]:
    count = {}
    for value in nums:
        count[value] = count.get(value, 0) + 1

    buckets = [[] for _ in range(len(nums) + 1)]
    for value, frequency in count.items():
        buckets[frequency].append(value)

    result = []
    for frequency in range(len(nums), 0, -1):
        for value in buckets[frequency]:
            result.append(value)
            if len(result) == k:
                return result
    return result
`,
  solutionExplanation: `Primeiro contamos as ocorrências de cada valor em um dicionário. Em vez de ordenar os valores pela contagem, usamos o fato de que nenhuma contagem passa de \`n\`: \`buckets[f]\` guarda os valores que aparecem exatamente \`f\` vezes.

Percorrendo os buckets da maior contagem para a menor, os primeiros \`k\` valores encontrados são os mais frequentes.

Tempo \`O(n)\`: uma passada para contar, uma para distribuir e uma pelos \`n + 1\` buckets. Espaço \`O(n)\`.

Uma alternativa é manter um heap mínimo de tamanho \`k\` sobre as contagens, com tempo \`O(n log k)\`.`,
  examples: [
    { args: [[1, 1, 1, 2, 2, 3], 2], expected: [1, 2] },
    { args: [[1], 1], expected: [1] },
    { args: [[4, 4, 4, 4, -1, -1, 7, 7, 7], 2], expected: [4, 7] },
  ],
  battery: [
    { args: [[7, 7, 7], 1], expected: [7] },
    { args: [[1, 2], 2], expected: [1, 2] },
    { args: [[-1, -1, -2, -2, -2, 3], 1], expected: [-2] },
    { args: [[5, 5, 5, 5, 1, 2, 2, 3, 3, 3], 2], expected: [5, 3] },
    { args: [[9, 8, 8, 7, 7, 7, 6, 6, 6, 6], 3], expected: [6, 7, 8] },
    { args: [[0, 0, 0, 1, 1, -1], 2], expected: [0, 1] },
    { args: [[10000, -10000, 10000, -10000, 10000, 0], 2], expected: [10000, -10000] },
    { args: [[3, 1, 2, 3, 1, 3, 2, 3, 1, 4], 3], expected: [3, 1, 2] },
    { args: [[2, 2, 1, 1, 1, 3, 3, 3, 3, 4, 4, 4, 4, 4], 4], expected: [4, 3, 1, 2] },
    { args: [[6, 5, 6, 5, 6, 4, 4, 4, 4, 9], 1], expected: [4] },
    { args: [[1, 1, 2, 2, 3, 3, 4, 4, 5, 5], 5], expected: [1, 2, 3, 4, 5] },
    {
      args: [[100, 1, 100, 2, 100, 3, 100, 4, 50, 50, 50, 5, 25, 25, 6], 3],
      expected: [100, 50, 25],
    },
  ],
};
