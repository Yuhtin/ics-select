import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated
// cases, in the order the official solution returns the triplets.
function zeroSumTriplets(input: number[]): number[][] {
  const nums = [...input].sort((a, b) => a - b);
  const at = (i: number): number => nums[i] ?? 0;
  const triplets: number[][] = [];
  for (let i = 0; i < nums.length - 2 && at(i) <= 0; i += 1) {
    if (i > 0 && at(i) === at(i - 1)) continue;
    let left = i + 1;
    let right = nums.length - 1;
    while (left < right) {
      const total = at(i) + at(left) + at(right);
      if (total < 0) left += 1;
      else if (total > 0) right -= 1;
      else {
        triplets.push([at(i), at(left), at(right)]);
        left += 1;
        right -= 1;
        while (left < right && at(left) === at(left - 1)) left += 1;
      }
    }
  }
  return triplets;
}

// Three inputs of the largest allowed size, 2000 elements: one value repeated
// everywhere, scrambled values over the whole allowed range, and scrambled
// values in a narrow range, where every triplet can be formed in many ways.
const ALL_ZEROS = Array.from({ length: 2000 }, () => 0);
const WIDE_RANGE = Array.from({ length: 2000 }, (_, i) => ((i * i * 31 + i * 7) % 199_999) - 99_999);
const NARROW_RANGE = Array.from({ length: 2000 }, (_, i) => ((i * i * 31 + i * 7) % 41) - 20);

export const threeSum: ProblemSeed = {
  slug: '3sum',
  title: '3Sum',
  libraryItem: { title: 'LeetCode 15 — 3Sum', url: 'https://leetcode.com/problems/3sum/' },
  statement: `Você recebe uma lista de inteiros \`nums\`. Encontre todas as trincas que somam zero: três elementos de \`nums\`, tirados de três posições diferentes, cuja soma é \`0\`.

Duas trincas são a mesma quando têm os mesmos três valores, não importa de quais posições eles vieram nem em que ordem estão: \`[-1, 0, 1]\` e \`[1, -1, 0]\` são a mesma trinca. Cada trinca diferente aparece exatamente uma vez na resposta, mesmo que a lista permita formá-la de várias maneiras.

Devolva a lista de trincas, cada uma como uma lista de três inteiros. Se nenhuma trinca soma zero, devolva a lista vazia.

A ordem não importa: as trincas podem vir em qualquer ordem, e os três valores dentro de cada trinca também.

## Restrições

- \`3 <= len(nums) <= 2000\`
- \`-10^5 <= nums[i] <= 10^5\`

## Para ir além

Testar todas as combinações de três posições funciona, mas custa \`O(n³)\`. Consegue chegar a \`O(n²)\`?`,
  functionName: 'three_sum',
  params: [{ name: 'nums', type: 'list[int]' }],
  returnType: 'list[list[int]]',
  starterCode: `def three_sum(nums: list[int]) -> list[list[int]]:
    # Write your solution here
    pass`,
  comparison: 'ANY_ORDER_NESTED',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Fixe um dos três valores. O que falta é achar dois outros elementos que somem o oposto dele: um problema de "dois valores com soma conhecida", repetido para cada valor fixado.',
    'Ordenar a lista ajuda duas vezes. Com os valores em ordem, o par que completa a trinca pode ser procurado com dois índices que partem das pontas do trecho restante e andam em direção ao meio.',
    'A ordenação também resolve as trincas repetidas: valores iguais ficam lado a lado. Não fixe o mesmo valor duas vezes e, depois de encontrar uma trinca, pule os valores iguais ao que você acabou de usar.',
  ],
  solutionCode: `def three_sum(nums: list[int]) -> list[list[int]]:
    nums = sorted(nums)
    n = len(nums)
    triplets = []
    for i in range(n - 2):
        if nums[i] > 0:
            break
        if i > 0 and nums[i] == nums[i - 1]:
            continue
        left, right = i + 1, n - 1
        while left < right:
            total = nums[i] + nums[left] + nums[right]
            if total < 0:
                left += 1
            elif total > 0:
                right -= 1
            else:
                triplets.append([nums[i], nums[left], nums[right]])
                left += 1
                right -= 1
                while left < right and nums[left] == nums[left - 1]:
                    left += 1
    return triplets
`,
  solutionExplanation: `Com a lista ordenada, fixamos o menor valor da trinca, \`nums[i]\`, e procuramos os outros dois no trecho à direita dele com dois índices: \`left\` logo depois de \`i\` e \`right\` no fim. Se a soma dos três é negativa, ela precisa crescer e \`left\` avança; se é positiva, \`right\` recua; se é zero, a trinca entra na resposta e os dois índices andam.

As repetições são evitadas em dois pontos, e os dois dependem de a lista estar ordenada. Um valor igual ao anterior não é fixado de novo, porque produziria as mesmas trincas. E, depois de registrar uma trinca, \`left\` pula os valores iguais ao que acabou de ser usado; com \`nums[i]\` fixo e \`nums[left]\` diferente do anterior, o terceiro valor também muda.

Quando \`nums[i]\` é positivo, os três valores seriam positivos e a soma não tem como ser zero: o laço pode parar.

Tempo \`O(n²)\`: a ordenação custa \`O(n log n)\` e, para cada valor fixado, os dois índices percorrem o resto da lista uma vez. Espaço \`O(n)\` para a cópia ordenada, além da resposta.`,
  examples: [
    { args: [[4, -1, -3, 2, -1, 0]], expected: [[-3, -1, 4], [-1, -1, 2]] },
    { args: [[1, 2, 3]], expected: [] },
    { args: [[0, 0, 0, 0]], expected: [[0, 0, 0]] },
  ],
  battery: [
    { args: [[0, 0, 0]], expected: [[0, 0, 0]] },
    { args: [[1, -1, 0]], expected: [[-1, 0, 1]] },
    { args: [[1, 1, -2]], expected: [[-2, 1, 1]] },
    { args: [[1, -2, 5]], expected: [] },
    { args: [[1, 2, 3, 4, 5]], expected: [] },
    { args: [[-5, -4, -3, -2, -1]], expected: [] },
    { args: [[-1, -1, -1, 2, 2]], expected: [[-1, -1, 2]] },
    { args: [[-2, 0, 0, 2, 2]], expected: [[-2, 0, 2]] },
    { args: [[3, -3, 0, 0, 0, 3, -3]], expected: [[-3, 0, 3], [0, 0, 0]] },
    { args: [[2, 2, -4, 2, -4, 8]], expected: [[-4, -4, 8], [-4, 2, 2]] },
    { args: [[100000, -100000, 0, 50000, 50000]], expected: [[-100000, 0, 100000], [-100000, 50000, 50000]] },
    { args: [ALL_ZEROS], expected: zeroSumTriplets(ALL_ZEROS) },
    { args: [WIDE_RANGE], expected: zeroSumTriplets(WIDE_RANGE) },
    { args: [NARROW_RANGE], expected: zeroSumTriplets(NARROW_RANGE) },
  ],
};
