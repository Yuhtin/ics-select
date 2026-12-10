import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function trappedWater(height: number[]): number {
  let left = 0;
  let right = height.length - 1;
  let leftMax = 0;
  let rightMax = 0;
  let water = 0;
  while (left < right) {
    const l = height[left] ?? 0;
    const r = height[right] ?? 0;
    if (l < r) {
      leftMax = Math.max(leftMax, l);
      water += leftMax - l;
      left += 1;
    } else {
      rightMax = Math.max(rightMax, r);
      water += rightMax - r;
      right -= 1;
    }
  }
  return water;
}

// 6 * 10^4 columns forming one wide valley: the ground goes down to the
// middle and up again, with small bumps all the way.
const VALLEY: number[] = Array.from(
  { length: 60_000 },
  (_, i) => Math.floor(Math.abs(i - 30_000) / 320) + ((i * 7_919) % 7),
);

// 2 * 10^4 columns with scrambled heights from 0 to 10^5.
const SCRAMBLED: number[] = (() => {
  let seed = 42;
  return Array.from({ length: 20_000 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return seed % 100_001;
  });
})();

// Two walls of the greatest height, 3 * 10^4 columns apart, with nothing between them.
const TWO_WALLS: number[] = Array.from({ length: 30_000 }, (_, i) => (i === 0 || i === 29_999 ? 200_000 : 0));

export const trappingRainWater: ProblemSeed = {
  slug: 'trapping-rain-water',
  title: 'Trapping Rain Water',
  libraryItem: { title: 'LeetCode 42 — Trapping Rain Water', url: 'https://leetcode.com/problems/trapping-rain-water/' },
  statement: `Um terreno é visto de lado como uma fileira de colunas coladas umas nas outras, todas com largura 1. A lista \`height\` traz a altura de cada coluna, da esquerda para a direita; altura \`0\` significa que ali não há coluna.

Chove até não caber mais água. A água que cai sobre uma coluna só fica ali se houver, em algum lugar à esquerda **e** em algum lugar à direita, uma coluna mais alta que a segure. Nas duas pontas da fileira não há parede: o que chega lá escorre para fora.

Em \`[3, 0, 2]\`, o vão do meio fica entre uma coluna de altura 3 e uma de altura 2. A água sobe até o nível 2 e transborda pela direita, então ficam 2 unidades presas. Em \`[1, 2, 3, 2, 1]\` nada fica: de qualquer ponto a água tem para onde descer até uma das pontas.

Devolva quantas unidades de água ficam presas depois da chuva. Uma unidade é um quadrado de lado 1.

## Restrições

- \`1 <= len(height) <= 6 * 10^4\`
- \`0 <= height[i] <= 2 * 10^5\`

## Para ir além

Dá para responder, coluna por coluna, procurando a mais alta de cada lado, mas isso custa \`O(n²)\`. Consegue chegar a \`O(n)\`? E usando só \`O(1)\` de memória extra?`,
  functionName: 'trap',
  params: [{ name: 'height', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def trap(height: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Pense em uma coluna só. Até que nível a água sobe em cima dela? Isso depende de duas alturas: a da coluna mais alta à esquerda e a da mais alta à direita.',
    'A água sobre a coluna \`i\` sobe até o menor desses dois máximos. Se você incluir a própria coluna na conta dos máximos, a quantidade ali é \`min(maior_à_esquerda, maior_à_direita) - height[i]\`, que nunca fica negativa.',
    'Calcular os dois máximos do zero para cada coluna repete trabalho. O maior até a posição \`i\` sai do maior até \`i - 1\` com uma comparação; o mesmo vale vindo da direita.',
    'Para não guardar listas: avance com um ponteiro em cada ponta. O lado cuja coluna atual é mais baixa já pode ser resolvido, porque do outro lado existe com certeza uma parede pelo menos tão alta quanto ela.',
  ],
  solutionCode: `def trap(height: list[int]) -> int:
    left, right = 0, len(height) - 1
    left_max = right_max = 0
    water = 0
    while left < right:
        if height[left] < height[right]:
            left_max = max(left_max, height[left])
            water += left_max - height[left]
            left += 1
        else:
            right_max = max(right_max, height[right])
            water += right_max - height[right]
            right -= 1
    return water
`,
  solutionExplanation: `A água sobre uma coluna sobe até o menor entre dois valores: a maior altura do começo da lista até ela e a maior altura dela até o fim. Acima disso, escorre pelo lado da parede mais baixa. A resposta é a soma, para todas as colunas, desse nível menos a altura da coluna.

A solução percorre a lista com dois ponteiros, um em cada ponta, e guarda a maior altura já vista por cada um: \`left_max\` e \`right_max\`.

A cada passo ela resolve a coluna do lado mais baixo. Se \`height[left] < height[right]\`, a coluna em \`right\` é uma parede à direita mais alta que a coluna em \`left\`. Mais que isso: enquanto o ponteiro da esquerda avançava, o da direita estava parado em uma coluna pelo menos tão alta quanto tudo que a esquerda já viu, então \`left_max\` nunca passa de \`height[right]\`. O nível da água em \`left\` é, portanto, decidido só por \`left_max\`, e a coluna contribui com \`left_max - height[left]\`. O caso contrário é simétrico, com \`right_max\`.

Atualizar o máximo antes de somar faz uma coluna que é a mais alta do seu lado contribuir com zero, sem precisar de um \`if\`.

O laço para quando os ponteiros se encontram. A coluna que sobra é a mais alta da lista (ou uma delas) e não segura água em cima de si.

Tempo \`O(n)\`: cada passo move um ponteiro. Espaço extra \`O(1)\`.`,
  examples: [
    { args: [[3, 0, 2]], expected: 2 },
    { args: [[2, 1, 4, 0, 1, 3]], expected: 6 },
    { args: [[1, 2, 3, 2, 1]], expected: 0 },
  ],
  battery: [
    { args: [[0]], expected: 0 },
    { args: [[7]], expected: 0 },
    { args: [[4, 9]], expected: 0 },
    { args: [[9, 4]], expected: 0 },
    { args: [[5, 5]], expected: 0 },
    { args: [[2, 0, 2]], expected: 2 },
    { args: [[1, 0, 2]], expected: 1 },
    { args: [[4, 0, 2]], expected: 2 },
    { args: [[2, 0, 1]], expected: 1 },
    { args: [[1, 3, 1]], expected: 0 },
    { args: [[0, 0, 0]], expected: 0 },
    { args: [[3, 3, 3]], expected: 0 },
    { args: [[0, 5, 0]], expected: 0 },
    { args: [[5, 0, 0]], expected: 0 },
    { args: [[3, 0, 0, 3]], expected: 6 },
    { args: [[3, 1, 2, 3]], expected: 3 },
    { args: [[1, 2, 3, 4]], expected: 0 },
    { args: [[4, 3, 2, 1]], expected: 0 },
    { args: [[0, 2, 0, 0]], expected: 0 },
    { args: [[5, 1, 2, 1, 5]], expected: 11 },
    { args: [[3, 0, 3, 0, 2]], expected: 5 },
    { args: [[2, 0, 3, 0, 3]], expected: 5 },
    { args: [[1, 0, 1, 5, 5]], expected: 1 },
    { args: [[5, 5, 1, 0, 1]], expected: 1 },
    { args: [[4, 1, 3, 1, 2]], expected: 3 },
    { args: [[2, 1, 3, 1, 4]], expected: 3 },
    { args: [[3, 0, 1, 0, 3]], expected: 8 },
    { args: [[0, 3, 0, 1, 0]], expected: 1 },
    { args: [[0, 1, 0, 3, 0]], expected: 1 },
    { args: [[6, 2, 4, 2, 6, 2, 4]], expected: 12 },
    { args: [[2, 4, 2, 6, 2, 4, 2]], expected: 4 },
    { args: [[1, 0, 2, 0, 3, 0, 2, 0, 1]], expected: 6 },
    { args: [[3, 0, 2, 0, 1, 0, 2, 0, 3]], expected: 16 },
    { args: [[5, 4, 3, 2, 3, 4, 5]], expected: 9 },
    { args: [[5, 4, 3, 2, 1, 6]], expected: 10 },
    { args: [[6, 1, 2, 3, 4, 5]], expected: 10 },
    { args: [[2, 2, 0, 2, 2]], expected: 2 },
    { args: [[4, 0, 4, 0, 4]], expected: 8 },
    { args: [[7, 0, 0, 0, 0, 0, 0, 1]], expected: 6 },
    { args: [[1, 0, 0, 0, 0, 0, 0, 7]], expected: 6 },
    { args: [[1000, 0, 1000]], expected: 1000 },
    { args: [[100000, 0, 100000]], expected: 100000 },
    { args: [[100000, 99999, 100000]], expected: 1 },
    { args: [[0, 100000, 0, 0, 100000, 0]], expected: 200000 },
    { args: [[150, 20, 150]], expected: 130 },
    { args: [[3, 1, 0, 2, 0, 1, 4, 0, 2, 1, 0, 3]], expected: 20 },
    { args: [[0, 4, 0, 3, 0, 2, 0, 1, 0]], expected: 6 },
    { args: [[0, 1, 0, 2, 0, 3, 0, 4, 0]], expected: 6 },
    { args: [[9, 0, 8, 0, 9, 0, 7, 0, 9]], expected: 39 },
    { args: [[2, 0, 5, 0, 2, 0, 5, 0, 2]], expected: 17 },
    { args: [[10, 9, 8, 0, 8, 9, 10]], expected: 16 },
    { args: [[200000, 0, 200000]], expected: 200000 },
    { args: [[200000, 199999, 200000]], expected: 1 },
    { args: [[0, 200000, 0, 0, 0, 200000, 0]], expected: 600000 },
    { args: [[200000, 0, 0, 100000]], expected: 200000 },
    { args: [VALLEY], expected: trappedWater(VALLEY) },
    { args: [SCRAMBLED], expected: trappedWater(SCRAMBLED) },
    { args: [TWO_WALLS], expected: trappedWater(TWO_WALLS) },
  ],
};
