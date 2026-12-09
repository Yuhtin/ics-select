import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function increment(digits: number[]): number[] {
  const result = [...digits];
  for (let i = result.length - 1; i >= 0; i -= 1) {
    const digit = result[i] ?? 0;
    if (digit < 9) {
      result[i] = digit + 1;
      return result;
    }
    result[i] = 0;
  }
  return [1, ...result];
}

// Largest allowed input, 1000 digits, in the two shapes that matter: every
// digit is a 9, and a long run of 9s after other digits.
const ALL_NINES = Array.from({ length: 1000 }, () => 9);
const SEVENS_THEN_NINES = Array.from({ length: 1000 }, (_, i) => (i < 500 ? 7 : 9));

export const plusOne: ProblemSeed = {
  slug: 'plus-one',
  title: 'Plus One',
  libraryItem: { title: 'LeetCode 66 — Plus One', url: 'https://leetcode.com/problems/plus-one/' },
  statement: `A lista \`digits\` representa um inteiro não negativo, um dígito por posição, do mais significativo para o menos significativo: \`[4, 0, 7]\` é o número 407. Some 1 a esse número e devolva o resultado no mesmo formato.

A entrada não tem zeros à esquerda; o número zero é representado por \`[0]\`. A resposta segue a mesma regra.

## Restrições

- \`1 <= len(digits) <= 1000\`
- \`0 <= digits[i] <= 9\`
- \`digits[0]\` só é \`0\` quando \`digits\` é \`[0]\`.

## Para ir além

Em Python dá para juntar os dígitos em um inteiro, somar 1 e separar de novo. Consegue resolver mexendo só na lista, como seria preciso em uma linguagem em que um número de 1000 dígitos não cabe em um inteiro?`,
  functionName: 'plus_one',
  params: [{ name: 'digits', type: 'list[int]' }],
  returnType: 'list[int]',
  starterCode: `def plus_one(digits: list[int]) -> list[int]:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Lembre da soma feita no papel: ela começa pelo último dígito. Se ele é menor que 9, basta aumentá-lo e nada mais muda.',
    'Um 9 vira 0 e o "vai um" passa para o dígito da esquerda, que pode ser outro 9. O processo se repete até encontrar um dígito menor que 9.',
    'E se todos os dígitos forem 9? Depois de zerar a lista inteira ainda sobra um "vai um": a resposta tem um dígito a mais do que a entrada.',
  ],
  solutionCode: `def plus_one(digits: list[int]) -> list[int]:
    for i in range(len(digits) - 1, -1, -1):
        if digits[i] < 9:
            digits[i] += 1
            return digits
        digits[i] = 0
    return [1] + digits
`,
  solutionExplanation: `É a soma feita no papel, do último dígito para o primeiro. Um dígito menor que 9 simplesmente aumenta em 1 e a conta termina ali, porque nada à esquerda dele muda. Um 9 vira 0 e o "vai um" segue para a posição anterior.

Se o laço termina sem devolver nada, todos os dígitos eram 9 e a lista agora só tem zeros: falta o 1 na frente, e a resposta fica com um dígito a mais do que a entrada.

Tempo \`O(n)\` no pior caso, quando há uma sequência longa de noves no fim; na maioria das entradas o laço para no primeiro passo. Espaço extra \`O(1)\`: a própria lista é alterada, e só o caso em que todos os dígitos são 9 cria uma lista nova.`,
  examples: [
    { args: [[4, 0, 7]], expected: [4, 0, 8] },
    { args: [[2, 9, 9]], expected: [3, 0, 0] },
    { args: [[9, 9]], expected: [1, 0, 0] },
  ],
  battery: [
    { args: [[0]], expected: [1] },
    { args: [[1]], expected: [2] },
    { args: [[8]], expected: [9] },
    { args: [[9]], expected: [1, 0] },
    { args: [[1, 0]], expected: [1, 1] },
    { args: [[1, 9]], expected: [2, 0] },
    { args: [[9, 8, 9]], expected: [9, 9, 0] },
    { args: [[9, 9, 9, 9]], expected: [1, 0, 0, 0, 0] },
    { args: [[1, 0, 0, 0]], expected: [1, 0, 0, 1] },
    { args: [[5, 9, 0, 9, 9]], expected: [5, 9, 1, 0, 0] },
    { args: [[8, 9, 9, 9]], expected: [9, 0, 0, 0] },
    {
      args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5]],
      expected: [1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 6],
    },
    { args: [ALL_NINES], expected: increment(ALL_NINES) },
    { args: [SEVENS_THEN_NINES], expected: increment(SEVENS_THEN_NINES) },
  ],
};
