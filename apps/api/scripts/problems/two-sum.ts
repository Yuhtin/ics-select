import type { ProblemSeed } from './types';

export const twoSum: ProblemSeed = {
  slug: 'two-sum',
  title: 'Two Sum',
  libraryItem: { title: 'LeetCode 1 — Two Sum', url: 'https://leetcode.com/problems/two-sum/' },
  statement: `Você recebe uma lista de inteiros \`nums\` e um inteiro \`target\`. Dois elementos de \`nums\`, em posições diferentes, somam exatamente \`target\`. Descubra quais são e devolva os índices deles.

Toda entrada tem exatamente uma resposta, e uma mesma posição não pode ser usada duas vezes.

Devolva uma lista com os dois índices em ordem crescente.

## Restrições

- \`2 <= len(nums) <= 10^4\`
- \`-10^9 <= nums[i] <= 10^9\`
- \`-10^9 <= target <= 10^9\`
- Existe exatamente um par válido.

## Para ir além

Comparar todos os pares funciona, mas custa \`O(n²)\`. Consegue resolver passando pela lista uma única vez?`,
  functionName: 'two_sum',
  params: [
    { name: 'nums', type: 'list[int]' },
    { name: 'target', type: 'int' },
  ],
  returnType: 'list[int]',
  starterCode: `def two_sum(nums: list[int], target: int) -> list[int]:
    # Write your solution here
    pass
`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Para cada número `x`, o par dele só pode ser `target - x`. A pergunta vira: esse complemento já apareceu?',
    'Uma busca em lista custa `O(n)`. Que estrutura responde "já vi este valor?" em `O(1)`?',
    'Percorra a lista guardando `valor -> índice` em um dicionário. Antes de guardar o valor atual, consulte se o complemento dele já está lá.',
  ],
  solutionCode: `def two_sum(nums: list[int], target: int) -> list[int]:
    seen = {}
    for i, value in enumerate(nums):
        j = seen.get(target - value)
        if j is not None:
            return [j, i]
        seen[value] = i
    return []
`,
  solutionExplanation: `A ideia é trocar a busca pelo par por uma consulta em dicionário. Ao visitar \`nums[i]\`, o único valor que fecha a soma é \`target - nums[i]\`. Se ele já foi visto, o dicionário devolve o índice dele na hora; se não, guardamos o valor atual e seguimos.

Como o índice guardado é sempre anterior ao atual, \`[j, i]\` já sai em ordem crescente.

Tempo \`O(n)\`: uma passada, com consulta e inserção em \`O(1)\` amortizado. Espaço \`O(n)\` para o dicionário.`,
  examples: [
    { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
    { args: [[3, 2, 4], 6], expected: [1, 2] },
    { args: [[3, 3], 6], expected: [0, 1] },
  ],
  battery: [
    { args: [[1, 2], 3], expected: [0, 1] },
    { args: [[-1, -2, -3, -4, -5], -8], expected: [2, 4] },
    { args: [[0, 4, 3, 0], 0], expected: [0, 3] },
    { args: [[1, 5, 8, 12, 20], 32], expected: [3, 4] },
    { args: [[-10, 7, 19, 15, 3], 9], expected: [0, 2] },
    { args: [[5, 75, 25], 100], expected: [1, 2] },
    { args: [[2, 5, 5, 11], 10], expected: [1, 2] },
    { args: [[1000000000, -1000000000, 7, 1], 0], expected: [0, 1] },
  ],
};
