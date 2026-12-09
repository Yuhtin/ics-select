import type { ProblemSeed } from './types';

// 7 * 10^4 different values, the integers from 0 to 69999 in scrambled order
// (7919 has no factor in common with 70000).
const ALL_DISTINCT = Array.from({ length: 70_000 }, (_, i) => (i * 7919) % 70_000);

// 2000 values, all different except the last one, which repeats the one in
// the middle of the list. Multiples of 7919 modulo the prime 100003 never
// repeat within the first 100003 terms.
const LATE_DUPLICATE = Array.from(
  { length: 2_000 },
  (_, i) => (((i === 1_999 ? 1_000 : i) * 7919) % 100_003) - 50_000,
);

export const containsDuplicate: ProblemSeed = {
  slug: 'contains-duplicate',
  title: 'Contains Duplicate',
  libraryItem: { title: 'LeetCode 217 — Contains Duplicate', url: 'https://leetcode.com/problems/contains-duplicate/' },
  statement: `Você recebe uma lista de inteiros \`nums\`. Diga se algum valor aparece nela mais de uma vez.

Devolva \`True\` se pelo menos um valor se repete e \`False\` se todos os valores são diferentes entre si.

## Restrições

- \`1 <= len(nums) <= 10^5\`
- \`-10^9 <= nums[i] <= 10^9\`

## Para ir além

Comparar cada elemento com todos os outros funciona, mas custa \`O(n²)\`. Consegue decidir passando pela lista uma única vez?`,
  functionName: 'contains_duplicate',
  params: [{ name: 'nums', type: 'list[int]' }],
  returnType: 'bool',
  starterCode: `def contains_duplicate(nums: list[int]) -> bool:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'A repetição pode estar em qualquer lugar: os dois valores iguais não precisam ser vizinhos. Olhar só para pares lado a lado não basta, a não ser que a lista esteja ordenada.',
    'Ao chegar em um elemento, a única pergunta que importa é: "eu já vi esse valor antes?". Que estrutura responde isso sem percorrer de novo tudo o que ficou para trás?',
    'Guarde em um conjunto (`set`) os valores já vistos. Para cada elemento, consulte o conjunto antes de inserir: se o valor já está lá, existe repetição.',
  ],
  solutionCode: `def contains_duplicate(nums: list[int]) -> bool:
    seen = set()
    for value in nums:
        if value in seen:
            return True
        seen.add(value)
    return False
`,
  solutionExplanation: `Percorremos a lista uma vez, guardando em um conjunto os valores que já apareceram. Antes de guardar cada valor, perguntamos ao conjunto se ele já está lá: se estiver, encontramos uma repetição e podemos parar na hora. Se a lista acaba sem isso acontecer, todos os valores são diferentes.

Tempo \`O(n)\`: consultar e inserir em um conjunto custa \`O(1)\` em média. Espaço \`O(n)\`: no pior caso, sem repetição, o conjunto guarda a lista inteira.

Ordenar a lista e comparar cada elemento com o vizinho também resolve, em \`O(n log n)\` de tempo. Comparar \`len(set(nums))\` com \`len(nums)\` tem o mesmo custo da solução acima, mas não para cedo quando a repetição aparece logo no começo.`,
  examples: [
    { args: [[4, 9, 2, 9]], expected: true },
    { args: [[8, 3, 5]], expected: false },
    { args: [[-2, 7, 0, -2, 7]], expected: true },
  ],
  battery: [
    { args: [[1]], expected: false },
    { args: [[7, 7]], expected: true },
    { args: [[1, 2]], expected: false },
    { args: [[5, 1, 5]], expected: true },
    { args: [[0, 3, 0]], expected: true },
    { args: [[6, 0, 2, 0, 9]], expected: true },
    { args: [[-1, 1]], expected: false },
    { args: [[-3, 1, -3]], expected: true },
    { args: [[2, 2, 2, 2]], expected: true },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], expected: false },
    { args: [[3, 1, 4, 1, 5, 9, 2, 6]], expected: true },
    { args: [[10, 20, 30, 40, 50, 60, 70, 10]], expected: true },
    { args: [[1000000000, -1000000000, 1000000000]], expected: true },
    { args: [[1000000000, 999999999, -999999999, -1000000000]], expected: false },
    { args: [ALL_DISTINCT], expected: false },
    { args: [LATE_DUPLICATE], expected: true },
  ],
};
