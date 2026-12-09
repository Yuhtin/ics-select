import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated case.
function productExceptSelf(nums: number[]): number[] {
  let prefix = 1;
  const answer = nums.map((value) => {
    const before = prefix;
    prefix *= value;
    return before;
  });
  let suffix = 1;
  return answer
    .reverse()
    .map((before, i) => {
      const product = before * suffix;
      suffix *= nums[nums.length - 1 - i] ?? 1;
      // -0 and 0 are the same integer; JSON has only 0.
      return product + 0;
    })
    .reverse();
}

// Largest allowed input: 10^5 elements, every third one -1, two 2s, the rest
// 1, so every product stays within [-4, 4].
const LARGE_INPUT = Array.from({ length: 100_000 }, (_, i): number => {
  if (i === 1_000 || i === 77_777) return 2;
  return i % 3 === 0 ? -1 : 1;
});

export const productOfArrayExceptSelf: ProblemSeed = {
  slug: 'product-of-array-except-self',
  title: 'Product of Array Except Self',
  libraryItem: {
    title: 'LeetCode 238 — Product of Array Except Self',
    url: 'https://leetcode.com/problems/product-of-array-except-self/',
  },
  statement: `Você recebe uma lista de inteiros \`nums\`. Monte uma lista \`answer\` do mesmo tamanho em que \`answer[i]\` é o produto de todos os elementos de \`nums\`, menos o que está na posição \`i\`.

Há duas exigências sobre a forma de resolver: a solução deve rodar em tempo \`O(n)\` e não pode usar divisão. Calcular o produto total e dividir por \`nums[i]\` não vale, e o juiz recusa código que usa \`/\` ou \`//\`.

## Restrições

- \`2 <= len(nums) <= 10^5\`
- \`-30 <= nums[i] <= 30\`
- \`nums\` pode conter zeros.
- O produto de qualquer trecho de \`nums\` cabe em um inteiro de 32 bits.

## Para ir além

Consegue resolver usando apenas \`O(1)\` de espaço extra? A lista devolvida não entra nessa conta.`,
  functionName: 'product_except_self',
  params: [{ name: 'nums', type: 'list[int]' }],
  returnType: 'list[int]',
  starterCode: `def product_except_self(nums: list[int]) -> list[int]:
    # Write your solution here
    pass
`,
  comparison: 'EXACT',
  constraints: {
    forbidden: [
      {
        kind: 'operator',
        names: ['Div', 'FloorDiv'],
        message: 'This problem does not allow the / and // operators.',
      },
      {
        kind: 'operator',
        names: ['Pow'],
        message: 'This problem does not allow exponentiation.',
      },
      {
        kind: 'call',
        names: ['pow'],
        message: 'This problem does not allow exponentiation.',
      },
      {
        kind: 'call',
        names: ['divmod', 'truediv', 'floordiv', 'itruediv', 'ifloordiv'],
        message: 'This problem does not allow division functions such as divmod().',
      },
      {
        kind: 'call',
        names: ['eval', 'exec', '__import__'],
        message: 'This problem does not allow eval(), exec() or __import__().',
      },
      {
        kind: 'import',
        names: ['operator'],
        message: 'This problem does not allow the operator module.',
      },
      {
        kind: 'import',
        names: ['fractions', 'decimal'],
        message: 'This problem does not allow the fractions and decimal modules.',
      },
      {
        kind: 'attribute',
        names: [
          '__truediv__',
          '__floordiv__',
          '__rtruediv__',
          '__rfloordiv__',
          '__itruediv__',
          '__ifloordiv__',
          '__divmod__',
          '__rdivmod__',
        ],
        message: 'This problem does not allow calling the division methods directly.',
      },
    ],
  },
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'O produto de "todos menos o da posição `i`" se separa em duas partes independentes: tudo que está à esquerda de `i` vezes tudo que está à direita de `i`.',
    'O produto de tudo à esquerda de `i` é o produto de tudo à esquerda de `i - 1` vezes `nums[i - 1]`. Dá para calcular todos esses prefixos em uma única passada. O mesmo vale para os sufixos, andando de trás para frente.',
    'Faça duas passadas sobre a própria lista de resposta: na ida, grave em `answer[i]` o produto dos elementos à esquerda; na volta, multiplique `answer[i]` pelo produto acumulado dos elementos à direita, guardado em uma única variável.',
  ],
  solutionCode: `def product_except_self(nums: list[int]) -> list[int]:
    n = len(nums)
    answer = [1] * n

    prefix = 1
    for i in range(n):
        answer[i] = prefix
        prefix *= nums[i]

    suffix = 1
    for i in range(n - 1, -1, -1):
        answer[i] *= suffix
        suffix *= nums[i]

    return answer
`,
  solutionExplanation: `O valor pedido para a posição \`i\` é o produto do que vem antes de \`i\` multiplicado pelo produto do que vem depois. Nenhuma das duas partes inclui \`nums[i]\`, então não há nada para "desfazer" com divisão.

Na primeira passada, \`prefix\` carrega o produto de tudo que já ficou para trás, e esse valor é gravado em \`answer[i]\` antes de \`nums[i]\` entrar na conta. Na segunda passada, de trás para frente, \`suffix\` faz o mesmo papel para o lado direito e é multiplicado sobre o que já estava em \`answer[i]\`.

Zeros não precisam de tratamento especial: eles simplesmente zeram os prefixos e sufixos que os contêm.

Tempo \`O(n)\`: duas passadas. Espaço extra \`O(1)\`: duas variáveis, além da lista devolvida.`,
  examples: [
    { args: [[1, 2, 3, 4]], expected: [24, 12, 8, 6] },
    { args: [[-1, 1, 0, -3, 3]], expected: [0, 0, 9, 0, 0] },
  ],
  battery: [
    { args: [[3, 7]], expected: [7, 3] },
    { args: [[0, 0]], expected: [0, 0] },
    { args: [[0, 5]], expected: [5, 0] },
    { args: [[1, 1, 1, 1, 1]], expected: [1, 1, 1, 1, 1] },
    { args: [[-2, -3, -4]], expected: [12, 8, 6] },
    { args: [[2, 0, 4, 0, 6]], expected: [0, 0, 0, 0, 0] },
    { args: [[5, 0, 2, 3]], expected: [0, 30, 0, 0] },
    { args: [[-1, -1, -1, -1]], expected: [-1, -1, -1, -1] },
    { args: [[30, -30, 30, -30, 30]], expected: [810000, -810000, 810000, -810000, 810000] },
    { args: [[2, 3, 5, 7, 11, 13]], expected: [15015, 10010, 6006, 4290, 2730, 2310] },
    { args: [[1, -1, 2, -2, 3, -3, 1, 1]], expected: [-36, 36, -18, 18, -12, 12, -36, -36] },
    { args: [[2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2]], expected: [524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288, 524288] },
    { args: [LARGE_INPUT], expected: productExceptSelf(LARGE_INPUT) },
  ],
};
