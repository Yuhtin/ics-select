import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated
// cases. Arrival times are compared as fractions, by cross-multiplication.
function fleetsArriving(target: number, position: number[], speed: number[]): number {
  const cars = position.map((p, i) => ({ distance: target - p, speed: speed[i] ?? 1 }));
  cars.sort((a, b) => a.distance - b.distance);
  let fleets = 0;
  let lead = { distance: 0, speed: 1 };
  for (const car of cars) {
    if (car.distance * lead.speed > lead.distance * car.speed) {
      fleets += 1;
      lead = car;
    }
  }
  return fleets;
}

// 52000 cars filling every kilometre of a 52000 km road, listed in
// scrambled order. The 8700 cars farthest from the destination drive at 1
// and the others at 9, except the one at kilometre 30349, which drives at 1
// and holds back the 21649 cars right behind it.
const FULL_ROAD_POSITION: number[] = Array.from({ length: 52_000 }, (_, i) => (i * 7_919) % 52_000);
const FULL_ROAD_SPEED: number[] = FULL_ROAD_POSITION.map((p) => (p < 8_700 || p === 30_349 ? 1 : 9));

// 1500 cars spread over a 10^6 km road, with scrambled speeds up to 10^6.
const LONG_ROAD_POSITION: number[] = Array.from({ length: 1_500 }, (_, i) => (i * 664_579) % 1_000_000);
const LONG_ROAD_SPEED: number[] = (() => {
  let seed = 853;
  return Array.from({ length: 1_500 }, () => {
    seed = (seed * 48_271) % 2_147_483_647;
    return 1 + (seed % 1_000_000);
  });
})();

export const carFleet: ProblemSeed = {
  slug: 'car-fleet',
  title: 'Car Fleet',
  libraryItem: { title: 'LeetCode 853 — Car Fleet', url: 'https://leetcode.com/problems/car-fleet/' },
  statement: `Vários carros seguem pela mesma estrada, todos no mesmo sentido, rumo a um destino que fica no quilômetro \`target\`. O carro \`i\` parte do quilômetro \`position[i]\` e anda a \`speed[i]\` quilômetros por hora. Todos partem ao mesmo tempo, e não há dois carros no mesmo ponto de partida. A lista não vem em nenhuma ordem em particular.

A estrada tem uma faixa só, então ninguém ultrapassa. Um carro que alcança outro mais lento cola nele e passa a andar na velocidade do carro da frente até o destino. Carros colados formam um **comboio**; um comboio também pode alcançar outro e se juntar a ele. Um carro que chega ao destino sem alcançar ninguém e sem ser alcançado é um comboio de um carro só.

Se um carro alcança outro exatamente no destino, os dois contam como o mesmo comboio.

Devolva quantos comboios chegam ao destino.

## Restrições

- \`1 <= len(position) == len(speed) <= 52000\`
- \`1 <= target <= 2 * 10^6\`
- \`0 <= position[i] < target\`, e todos os valores de \`position\` são diferentes.
- \`1 <= speed[i] <= 2 * 10^6\`
- Todos os valores são inteiros, mas os tempos de viagem podem não ser.

## Para ir além

Simular a estrada passo a passo é trabalhoso e lento. Tente responder olhando só para uma coisa: em quanto tempo cada carro chegaria ao destino se estivesse sozinho na estrada.`,
  functionName: 'car_fleet',
  params: [
    { name: 'target', type: 'int' },
    { name: 'position', type: 'list[int]' },
    { name: 'speed', type: 'list[int]' },
  ],
  returnType: 'int',
  starterCode: `def car_fleet(target: int, position: list[int], speed: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Calcule para cada carro o tempo que ele levaria até o destino com a estrada livre: \`(target - position[i]) / speed[i]\`. O que acontece de verdade com um carro depende só dos carros que estão à frente dele.',
    'Ordene os carros pela posição e percorra do mais próximo do destino para o mais distante. O primeiro nunca é atrapalhado por ninguém e é a frente de um comboio.',
    'Um carro alcança o comboio à frente quando o tempo dele com a estrada livre é menor ou igual ao tempo de chegada desse comboio. Se for maior, ele nunca alcança e vira a frente de um comboio novo. Compare com o tempo do comboio, não com o do carro imediatamente à frente: esse carro pode estar preso atrás de alguém mais lento.',
  ],
  solutionCode: `def car_fleet(target: int, position: list[int], speed: list[int]) -> int:
    fleets = 0
    slowest = 0.0
    for pos, spd in sorted(zip(position, speed), reverse=True):
        time = (target - pos) / spd
        if time > slowest:
            fleets += 1
            slowest = time
    return fleets
`,
  solutionExplanation: `Com a estrada livre, o carro \`i\` chegaria ao destino em \`(target - position[i]) / speed[i]\` horas. Na estrada de verdade ele pode demorar mais que isso, nunca menos, e quem pode atrasá-lo são só os carros que estão à frente.

Por isso a solução ordena os carros pela posição e os percorre do mais próximo do destino para o mais distante. A variável \`slowest\` guarda o tempo de chegada do comboio que está logo à frente do carro atual, que é o maior tempo de estrada livre visto até ali.

Para cada carro há dois casos. Se o tempo dele é menor ou igual a \`slowest\`, ele alcança o comboio da frente antes do destino, ou exatamente nele, e passa a chegar junto: não é um comboio novo, e \`slowest\` não muda. Se o tempo é maior, ele nunca alcança ninguém: vira a frente de um comboio novo e o tempo dele passa a ser o \`slowest\` para quem vem atrás.

A comparação é com o tempo do comboio, e não com o do carro imediatamente à frente, porque esse carro pode estar andando mais devagar do que conseguiria, preso atrás de outro.

Os tempos são frações. Com os limites deste problema, dois tempos diferentes ficam sempre diferentes também depois da divisão em ponto flutuante, e dois tempos iguais ficam iguais, então comparar o resultado de \`/\` é seguro. Quem preferir não depender disso pode comparar \`a / b\` com \`c / d\` verificando \`a * d\` contra \`c * b\`, só com inteiros.

Tempo \`O(n log n)\`, dominado pela ordenação; a passada é \`O(n)\`. Espaço \`O(n)\` para a lista ordenada.`,
  examples: [
    { args: [30, [10, 24, 0, 18], [4, 1, 3, 2]], expected: 2 },
    { args: [15, [0, 5, 10], [1, 2, 3]], expected: 3 },
    { args: [50, [20], [7]], expected: 1 },
  ],
  battery: [
    { args: [1, [0], [1]], expected: 1 },
    { args: [10, [9], [1]], expected: 1 },
    { args: [10, [0], [10]], expected: 1 },
    { args: [10, [0, 5], [1, 1]], expected: 2 },
    { args: [10, [5, 0], [1, 1]], expected: 2 },
    { args: [10, [0, 5], [2, 1]], expected: 1 },
    { args: [10, [5, 0], [1, 2]], expected: 1 },
    { args: [10, [0, 5], [3, 1]], expected: 1 },
    { args: [10, [0, 5], [1, 3]], expected: 2 },
    { args: [10, [5, 0], [3, 1]], expected: 2 },
    { args: [10, [0, 8], [5, 1]], expected: 1 },
    { args: [10, [0, 8], [4, 1]], expected: 2 },
    { args: [10, [0, 8], [6, 1]], expected: 1 },
    { args: [10, [8, 0], [1, 4]], expected: 2 },
    { args: [10, [8, 6, 0], [1, 4, 6]], expected: 1 },
    { args: [10, [0, 6, 8], [6, 4, 1]], expected: 1 },
    { args: [10, [8, 6, 0], [1, 4, 4]], expected: 2 },
    { args: [10, [8, 6, 0], [1, 1, 9]], expected: 2 },
    { args: [10, [0, 2, 4], [3, 2, 1]], expected: 1 },
    { args: [10, [4, 2, 0], [1, 2, 3]], expected: 1 },
    { args: [10, [0, 2, 4], [1, 2, 3]], expected: 3 },
    { args: [10, [0, 2, 4], [2, 2, 2]], expected: 3 },
    { args: [12, [0, 4, 8], [3, 2, 1]], expected: 1 },
    { args: [12, [8, 4, 0], [1, 2, 3]], expected: 1 },
    { args: [12, [0, 6, 9], [4, 2, 1]], expected: 1 },
    { args: [12, [9, 0, 6], [1, 4, 2]], expected: 1 },
    { args: [20, [0, 10], [4, 3]], expected: 2 },
    { args: [20, [0, 10], [5, 3]], expected: 2 },
    { args: [20, [0, 10], [7, 3]], expected: 1 },
    { args: [20, [15, 10, 5, 0], [1, 2, 3, 4]], expected: 1 },
    { args: [20, [15, 10, 5, 0], [1, 2, 3, 5]], expected: 1 },
    { args: [20, [15, 10, 5, 0], [2, 1, 3, 2]], expected: 2 },
    { args: [20, [0, 5, 10, 15], [4, 1, 5, 1]], expected: 2 },
    { args: [20, [10, 0, 15, 5], [5, 4, 1, 1]], expected: 2 },
    { args: [20, [18, 16, 14, 12], [1, 3, 5, 7]], expected: 1 },
    { args: [20, [12, 14, 16, 18], [7, 5, 3, 1]], expected: 1 },
    { args: [20, [18, 16, 14, 12], [1, 1, 1, 1]], expected: 4 },
    { args: [20, [18, 16, 14, 12], [4, 3, 2, 1]], expected: 4 },
    { args: [7, [0, 1, 2, 3, 4, 5, 6], [7, 6, 5, 4, 3, 2, 1]], expected: 1 },
    { args: [7, [0, 1, 2, 3, 4, 5, 6], [1, 1, 1, 1, 1, 1, 1]], expected: 7 },
    { args: [7, [6, 5, 4, 3, 2, 1, 0], [1, 2, 3, 4, 5, 6, 8]], expected: 1 },
    { args: [11, [9, 10, 2], [1, 1, 5]], expected: 2 },
    { args: [11, [9, 10], [2, 1]], expected: 1 },
    { args: [11, [9, 10], [3, 1]], expected: 1 },
    { args: [11, [10, 9], [1, 1]], expected: 2 },
    { args: [100, [0, 50], [3, 1]], expected: 1 },
    { args: [100, [0, 50], [2, 1]], expected: 1 },
    { args: [100, [0, 50], [1, 1]], expected: 2 },
    { args: [100, [99, 0], [1, 100]], expected: 1 },
    { args: [100, [99, 0], [1, 99]], expected: 2 },
    { args: [100, [99, 0], [1, 101]], expected: 1 },
    { args: [100, [90, 80, 0], [1, 5, 9]], expected: 2 },
    { args: [100, [90, 80, 0], [1, 5, 11]], expected: 1 },
    { args: [100, [90, 80, 0], [1, 1, 4]], expected: 3 },
    { args: [100, [90, 80, 70], [2, 1, 9]], expected: 2 },
    { args: [100, [70, 80, 90], [9, 1, 2]], expected: 2 },
    { args: [100, [0, 25, 50, 75], [8, 6, 4, 2]], expected: 1 },
    { args: [100, [0, 25, 50, 75], [8, 6, 4, 3]], expected: 2 },
    { args: [100, [75, 50, 25, 0], [2, 5, 6, 7]], expected: 2 },
    { args: [100, [10, 20, 30, 40, 50, 60], [9, 1, 7, 1, 5, 1]], expected: 3 },
    { args: [100, [60, 50, 40, 30, 20, 10], [1, 5, 1, 7, 1, 9]], expected: 3 },
    { args: [100, [10, 20, 30, 40, 50, 60], [1, 9, 1, 7, 1, 5]], expected: 4 },
    { args: [1000, [0, 1], [999, 1000]], expected: 2 },
    { args: [1000, [0, 1], [1000, 999]], expected: 1 },
    { args: [1000, [0, 500], [2, 1]], expected: 1 },
    { args: [1000, [0, 500], [3, 2]], expected: 2 },
    { args: [1000000, [0], [1]], expected: 1 },
    { args: [1000000, [999999], [1000000]], expected: 1 },
    { args: [1000000, [0, 999999], [1000000, 1]], expected: 1 },
    { args: [1000000, [0, 999999], [1, 1000000]], expected: 2 },
    { args: [1000000, [0, 1], [1000000, 999999]], expected: 1 },
    { args: [1000000, [0, 1], [999999, 1000000]], expected: 2 },
    { args: [1000000, [0, 37], [972973, 972937]], expected: 2 },
    { args: [1000000, [37, 0], [972937, 972974]], expected: 1 },
    { args: [1000000, [0, 500000, 750000], [4, 2, 1]], expected: 1 },
    { args: [1000000, [0, 500000, 750000], [4, 2, 3]], expected: 2 },
    { args: [1000000, [0, 1, 2, 3], [1000000, 999999, 999998, 999997]], expected: 1 },
    { args: [1000000, [3, 2, 1, 0], [333333, 333334, 333335, 333336]], expected: 1 },
    { args: [2000000, [0], [1]], expected: 1 },
    { args: [2000000, [1999999], [2000000]], expected: 1 },
    { args: [2000000, [0, 1], [2000000, 1999999]], expected: 1 },
    { args: [2000000, [0, 1], [1999999, 2000000]], expected: 2 },
    { args: [2000000, [0, 1999999], [2000000, 1]], expected: 1 },
    { args: [2000000, [0, 1999999], [1999999, 1]], expected: 2 },
    { args: [2000000, [0, 1000000, 1500000], [4, 2, 1]], expected: 1 },
    {
      args: [52_000, FULL_ROAD_POSITION, FULL_ROAD_SPEED],
      expected: fleetsArriving(52_000, FULL_ROAD_POSITION, FULL_ROAD_SPEED),
    },
    {
      args: [1_000_000, LONG_ROAD_POSITION, LONG_ROAD_SPEED],
      expected: fleetsArriving(1_000_000, LONG_ROAD_POSITION, LONG_ROAD_SPEED),
    },
  ],
};
