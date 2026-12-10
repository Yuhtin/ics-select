import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function minEatingSpeed(piles: number[], h: number): number {
  const hoursAt = (speed: number): number => piles.reduce((total, pile) => total + Math.floor((pile + speed - 1) / speed), 0);
  let low = 1;
  let high = Math.max(...piles);
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (hoursAt(middle) <= h) high = middle;
    else low = middle + 1;
  }
  return low;
}

// 10^4 piles with scrambled sizes from 1 to 10^9.
const SCRAMBLED: number[] = (() => {
  let seed = 875;
  return Array.from({ length: 10_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return 1 + (seed % 1_000_000_000);
  });
})();

// One pile of 10^9 bananas and 9999 piles of one banana.
const ONE_HUGE: number[] = [1_000_000_000, ...Array.from({ length: 9_999 }, () => 1)];

// 2000 piles of 10^9 bananas each.
const ALL_FULL: number[] = Array.from({ length: 2_000 }, () => 1_000_000_000);

// 2 * 10^4 piles with sizes cycling through 1 to 97.
const MANY_SMALL: number[] = Array.from({ length: 20_000 }, (_, i) => 1 + ((i * 37) % 97));

export const kokoEatingBananas: ProblemSeed = {
  slug: 'koko-eating-bananas',
  title: 'Koko Eating Bananas',
  libraryItem: {
    title: 'LeetCode 875 — Koko Eating Bananas',
    url: 'https://leetcode.com/problems/koko-eating-bananas/',
  },
  statement: `O abrigo fecha daqui a \`h\` horas, e até lá a gorila Koko precisa dar conta de todas as bananas que chegaram hoje. Elas vieram em cachos separados: \`piles[i]\` é o número de bananas do cacho \`i\`.

Quem regula o ritmo de Koko é você: um número inteiro \`k\`, o máximo de bananas que ela come por hora. O valor é escolhido antes de ela começar e vale até o fim. Com ele definido, cada hora de Koko funciona assim:

- A hora é dedicada a um cacho só, que ela escolhe entre os que ainda têm bananas.
- Ela come \`k\` bananas desse cacho, ou todas as que restam nele se forem menos de \`k\`.
- O tempo que sobra da hora não é aproveitado: ela só passa para outro cacho na hora seguinte.

Assim, um cacho de 14 bananas ocupa 3 horas no ritmo 5 (5, 5 e 4) e 2 horas no ritmo 7. A ordem em que ela escolhe os cachos não muda o total de horas.

Comer depressa faz mal a ela. Devolva o menor \`k\` com que todas as bananas acabam em no máximo \`h\` horas.

O número de horas nunca é menor que o número de cachos, então sempre existe um ritmo que serve.

## Restrições

- \`1 <= len(piles) <= 2 * 10^4\`
- \`1 <= piles[i] <= 2 * 10^9\`
- \`len(piles) <= h <= 2 * 10^9\`

## Para ir além

A resposta pode passar de um bilhão, então experimentar \`k = 1, 2, 3, ...\` não termina a tempo. Repare no que acontece com o total de horas quando o ritmo aumenta: ele nunca sobe. Como usar isso para descartar muitos ritmos de uma vez?`,
  functionName: 'min_eating_speed',
  params: [
    { name: 'piles', type: 'list[int]' },
    { name: 'h', type: 'int' },
  ],
  returnType: 'int',
  starterCode: `def min_eating_speed(piles: list[int], h: int) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Para um ritmo \`k\` escolhido, é fácil calcular quantas horas Koko gasta: cada cacho leva \`piles[i] / k\` horas, arredondando para cima. Some as horas de todos os cachos e compare com \`h\`.',
    'Entre quais valores a resposta pode estar? Com \`k\` igual ao tamanho do maior cacho, cada cacho leva uma hora, e isso sempre cabe em \`h\`. Aumentar \`k\` além disso não ajuda. O menor ritmo possível é 1.',
    'Aumentar \`k\` nunca aumenta as horas gastas. Então os ritmos se dividem em dois blocos: os lentos demais e, a partir de certo valor, os que servem. Esse valor é a resposta, e uma busca binária sobre \`k\` o encontra sem testar todos.',
    'Para arredondar uma divisão para cima usando só inteiros, some ao dividendo o divisor menos um e só então faça a divisão inteira.',
  ],
  solutionCode: `def min_eating_speed(piles: list[int], h: int) -> int:
    def hours_at(speed: int) -> int:
        return sum((pile + speed - 1) // speed for pile in piles)

    low, high = 1, max(piles)
    while low < high:
        middle = (low + high) // 2
        if hours_at(middle) <= h:
            high = middle
        else:
            low = middle + 1
    return low
`,
  solutionExplanation: `A função \`hours_at\` calcula quantas horas Koko gasta em um ritmo dado: cada cacho leva a quantidade dele dividida pelo ritmo, arredondada para cima, porque a hora em que o cacho acaba é gasta inteira nele. A expressão \`(pile + speed - 1) // speed\` faz esse arredondamento só com inteiros.

Quanto maior o ritmo, menos horas, ou a mesma quantidade. Por isso, se um ritmo serve, todos os maiores servem, e se um ritmo não serve, nenhum menor serve. A resposta é a fronteira: o menor ritmo que serve.

A busca acontece no intervalo de \`1\` até o tamanho do maior cacho. Esse limite de cima sempre serve: com ele cada cacho leva uma hora, e o enunciado garante que \`h\` é pelo menos o número de cachos.

A cada passo a solução testa o ritmo do meio. Se ele serve, a resposta é ele ou um ritmo menor, então o intervalo passa a terminar nele, sem descartá-lo. Se não serve, a resposta é maior, e o intervalo passa a começar no ritmo seguinte. Quando sobra um ritmo só, ele é a resposta.

Tempo \`O(n log m)\`, em que \`m\` é o tamanho do maior cacho: cerca de 31 testes para \`m = 2 * 10^9\`, cada um somando os \`n\` cachos. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[9, 4, 14], 6], expected: 5 },
    { args: [[25, 8, 17], 3], expected: 25 },
    { args: [[5, 5, 5], 100], expected: 1 },
  ],
  battery: [
    { args: [[1], 1], expected: 1 },
    { args: [[1], 2], expected: 1 },
    { args: [[1], 1000000000], expected: 1 },
    { args: [[1000000000], 1], expected: 1000000000 },
    { args: [[1000000000], 1000000000], expected: 1 },
    { args: [[1000000000], 2], expected: 500000000 },
    { args: [[1000000000], 3], expected: 333333334 },
    { args: [[1000000000], 999999999], expected: 2 },
    { args: [[999999999], 2], expected: 500000000 },
    { args: [[1000000000, 1], 2], expected: 1000000000 },
    { args: [[1000000000, 1], 3], expected: 500000000 },
    { args: [[1000000000, 1000000000], 2], expected: 1000000000 },
    { args: [[1000000000, 1000000000], 3], expected: 1000000000 },
    { args: [[1000000000, 1000000000], 4], expected: 500000000 },
    { args: [[1000000000, 1000000000, 1000000000], 1000000000], expected: 4 },
    { args: [[10], 1], expected: 10 },
    { args: [[10], 2], expected: 5 },
    { args: [[10], 3], expected: 4 },
    { args: [[10], 4], expected: 3 },
    { args: [[10], 5], expected: 2 },
    { args: [[10], 9], expected: 2 },
    { args: [[10], 10], expected: 1 },
    { args: [[10], 11], expected: 1 },
    { args: [[7], 2], expected: 4 },
    { args: [[7], 3], expected: 3 },
    { args: [[7], 6], expected: 2 },
    { args: [[7], 7], expected: 1 },
    { args: [[4, 4], 2], expected: 4 },
    { args: [[4, 4], 3], expected: 4 },
    { args: [[4, 4], 4], expected: 2 },
    { args: [[4, 4], 8], expected: 1 },
    { args: [[3, 9], 2], expected: 9 },
    { args: [[3, 9], 3], expected: 5 },
    { args: [[3, 9], 4], expected: 3 },
    { args: [[3, 9], 12], expected: 1 },
    { args: [[9, 3], 3], expected: 5 },
    { args: [[1, 1, 1], 3], expected: 1 },
    { args: [[1, 1, 1], 50], expected: 1 },
    { args: [[2, 2, 2], 3], expected: 2 },
    { args: [[2, 2, 2], 5], expected: 2 },
    { args: [[2, 2, 2], 6], expected: 1 },
    { args: [[6, 6, 6], 6], expected: 3 },
    { args: [[6, 6, 6], 7], expected: 3 },
    { args: [[6, 6, 6], 9], expected: 2 },
    { args: [[6, 6, 6], 17], expected: 2 },
    { args: [[6, 6, 6], 18], expected: 1 },
    { args: [[8, 1, 1], 3], expected: 8 },
    { args: [[8, 1, 1], 4], expected: 4 },
    { args: [[8, 1, 1], 5], expected: 3 },
    { args: [[8, 1, 1], 10], expected: 1 },
    { args: [[12, 7, 3], 5], expected: 6 },
    { args: [[12, 7, 3], 8], expected: 3 },
    { args: [[12, 7, 3], 22], expected: 1 },
    { args: [[5, 10, 15, 20], 4], expected: 20 },
    { args: [[5, 10, 15, 20], 5], expected: 15 },
    { args: [[5, 10, 15, 20], 6], expected: 10 },
    { args: [[5, 10, 15, 20], 10], expected: 5 },
    { args: [[5, 10, 15, 20], 49], expected: 2 },
    { args: [[5, 10, 15, 20], 50], expected: 1 },
    { args: [[20, 15, 10, 5], 7], expected: 10 },
    { args: [[1, 100], 2], expected: 100 },
    { args: [[1, 100], 3], expected: 50 },
    { args: [[1, 100], 11], expected: 10 },
    { args: [[1, 100], 101], expected: 1 },
    { args: [[100, 100, 1], 4], expected: 100 },
    { args: [[100, 100, 1], 5], expected: 50 },
    { args: [[17, 17, 17, 17, 17], 5], expected: 17 },
    { args: [[17, 17, 17, 17, 17], 6], expected: 17 },
    { args: [[17, 17, 17, 17, 17], 10], expected: 9 },
    { args: [[17, 17, 17, 17, 17], 84], expected: 2 },
    { args: [[17, 17, 17, 17, 17], 85], expected: 1 },
    { args: [[2, 3, 5, 7, 11, 13], 6], expected: 13 },
    { args: [[2, 3, 5, 7, 11, 13], 9], expected: 7 },
    { args: [[2, 3, 5, 7, 11, 13], 14], expected: 4 },
    { args: [[2, 3, 5, 7, 11, 13], 41], expected: 1 },
    { args: [[1000000, 1000001], 2], expected: 1000001 },
    { args: [[1000001, 1], 2], expected: 1000001 },
    { args: [[2000000, 3], 3], expected: 1000000 },
    { args: [[3000000], 2], expected: 1500000 },
    { args: [[999999937, 999999893], 3], expected: 999999893 },
    { args: [[999999937, 999999893], 4], expected: 499999969 },
    { args: [[999999937], 7], expected: 142857134 },
    { args: [[1000000000, 999999999, 999999998], 6], expected: 500000000 },
    { args: [[3, 3, 3, 3, 3, 3, 3, 3], 8], expected: 3 },
    { args: [[3, 3, 3, 3, 3, 3, 3, 3], 15], expected: 3 },
    { args: [[3, 3, 3, 3, 3, 3, 3, 3], 16], expected: 2 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 10], expected: 10 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 13], expected: 7 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 20], expected: 4 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 30], expected: 2 },
    { args: [[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 55], expected: 1 },
    { args: [[2147483, 2147483, 2147483], 2147483], expected: 4 },
    { args: [[30, 30, 30, 30], 7], expected: 30 },
    { args: [[30, 30, 30, 30], 11], expected: 15 },
    { args: [[64, 64], 5], expected: 32 },
    { args: [[64, 64], 7], expected: 22 },
    { args: [[64, 1], 9], expected: 8 },
    { args: [[9, 9, 9], 4], expected: 9 },
    { args: [[25, 25], 5], expected: 13 },
    { args: [[2000000000], 1], expected: 2000000000 },
    { args: [[2000000000], 2000000000], expected: 1 },
    { args: [[2000000000], 2], expected: 1000000000 },
    { args: [[2000000000], 3], expected: 666666667 },
    { args: [[2000000000, 2000000000], 3], expected: 2000000000 },
    { args: [[2000000000, 1], 2], expected: 2000000000 },
    { args: [[1999999999], 2], expected: 1000000000 },
    { args: [[2000000000, 2000000000, 2000000000], 2000000000], expected: 4 },
    { args: [[1], 2000000000], expected: 1 },
    { args: [[1999999999, 1500000000], 2], expected: 1999999999 },
    { args: [[1000000007], 1], expected: 1000000007 },
    { args: [[1000000008, 5], 2], expected: 1000000008 },
    { args: [[1073741824], 1], expected: 1073741824 },
    { args: [[1073741825, 7], 3], expected: 536870913 },
    { args: [SCRAMBLED, 25_000], expected: minEatingSpeed(SCRAMBLED, 25_000) },
    { args: [SCRAMBLED, 1_000_000_000], expected: minEatingSpeed(SCRAMBLED, 1_000_000_000) },
    { args: [ONE_HUGE, 10_000], expected: 1_000_000_000 },
    { args: [ONE_HUGE, 10_001], expected: 500_000_000 },
    { args: [ALL_FULL, 5_999], expected: 500_000_000 },
    { args: [MANY_SMALL, 20_000], expected: minEatingSpeed(MANY_SMALL, 20_000) },
    { args: [MANY_SMALL, 30_011], expected: minEatingSpeed(MANY_SMALL, 30_011) },
    { args: [MANY_SMALL, 2_000_000_000], expected: minEatingSpeed(MANY_SMALL, 2_000_000_000) },
  ],
};
