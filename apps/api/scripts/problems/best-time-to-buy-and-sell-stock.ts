import type { ProblemSeed } from './types';

// The official algorithm, used to derive the expected output of the generated cases.
function maxProfit(prices: number[]): number {
  let lowest = Number.POSITIVE_INFINITY;
  let best = 0;
  for (const price of prices) {
    lowest = Math.min(lowest, price);
    best = Math.max(best, price - lowest);
  }
  return best;
}

// 7 * 10^4 days, the price falling one unit every day, from 70000 down to 1.
// Every day is a new lowest price and no pair of days gives a profit.
const ALWAYS_FALLING = Array.from({ length: 70_000 }, (_, i) => 70_000 - i);

// 4000 days: the price loses one unit every five days, from 9000 down to
// about 8200, with a scrambled swing of up to 996 added on top. The best
// operation is smaller than the highest price minus the lowest one.
const FALLING_WITH_SWINGS = Array.from({ length: 4_000 }, (_, i) => 9_000 - Math.floor(i / 5) + ((i * 7919) % 997));

export const bestTimeToBuyAndSellStock: ProblemSeed = {
  slug: 'best-time-to-buy-and-sell-stock',
  title: 'Best Time to Buy and Sell Stock',
  libraryItem: {
    title: 'LeetCode 121 — Best Time to Buy And Sell Stock',
    url: 'https://leetcode.com/problems/best-time-to-buy-and-sell-stock/',
  },
  statement: `A lista \`prices\` traz o preço de uma ação em dias seguidos: \`prices[i]\` é o preço no dia \`i\`. Você pode fazer uma única operação: comprar uma ação em um dia e vendê-la em um dia posterior. O lucro da operação é o preço de venda menos o preço de compra.

Descubra o maior lucro possível. Se nenhuma operação dá lucro, o melhor é não operar: nesse caso, devolva \`0\`.

Devolva o lucro máximo como um inteiro.

## Restrições

- \`1 <= len(prices) <= 10^5\`
- \`0 <= prices[i] <= 10^5\`

## Para ir além

Testar todos os pares de dias funciona, mas custa \`O(n²)\`. Consegue resolver passando pela lista uma única vez?`,
  functionName: 'max_profit',
  params: [{ name: 'prices', type: 'list[int]' }],
  returnType: 'int',
  starterCode: `def max_profit(prices: list[int]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'A venda vem depois da compra. Por isso o maior preço menos o menor preço da lista nem sempre é uma operação possível: o menor pode aparecer depois do maior.',
    'Fixe o dia da venda. Qual é o melhor dia de compra para ele? Só existe uma informação sobre os dias anteriores que interessa.',
    'Percorra os dias guardando o menor preço visto até agora. Em cada dia, o melhor lucro vendendo ali é o preço do dia menos esse mínimo. A resposta é o maior desses lucros, ou `0` se nenhum for positivo.',
  ],
  solutionCode: `def max_profit(prices: list[int]) -> int:
    lowest = prices[0]
    best = 0
    for price in prices:
        if price < lowest:
            lowest = price
        elif price - lowest > best:
            best = price - lowest
    return best
`,
  solutionExplanation: `Para cada dia, tratado como o dia da venda, a melhor compra possível é o menor preço entre os dias anteriores. Então basta uma passada carregando duas informações: \`lowest\`, o menor preço visto até agora, e \`best\`, o maior lucro encontrado.

Quando o preço do dia é menor que \`lowest\`, ele passa a ser o novo mínimo, e vender nesse mesmo dia não daria lucro. Caso contrário, o lucro de vender nesse dia é \`price - lowest\`, e ficamos com ele se for melhor que \`best\`. Como \`best\` começa em \`0\`, uma lista em que o preço só cai devolve \`0\`.

Tempo \`O(n)\`: uma passada. Espaço extra \`O(1)\`: duas variáveis.`,
  examples: [
    { args: [[30, 12, 25, 18, 40, 22]], expected: 28 },
    { args: [[50, 41, 33, 20]], expected: 0 },
    { args: [[10, 60, 5, 20]], expected: 50 },
  ],
  battery: [
    { args: [[9]], expected: 0 },
    { args: [[3, 8]], expected: 5 },
    { args: [[8, 3]], expected: 0 },
    { args: [[4, 4, 4, 4]], expected: 0 },
    { args: [[1, 2, 3, 4, 5, 6]], expected: 5 },
    { args: [[6, 5, 4, 3, 2, 1]], expected: 0 },
    { args: [[9, 1, 5]], expected: 4 },
    { args: [[3, 8, 1, 2]], expected: 5 },
    { args: [[7, 2, 9, 1, 6]], expected: 7 },
    { args: [[15, 4, 9, 12, 1]], expected: 8 },
    { args: [[30, 8, 14, 6, 13, 2]], expected: 7 },
    { args: [[0, 100000]], expected: 100000 },
    { args: [[100000, 0]], expected: 0 },
    { args: [[2, 4, 1, 7, 3, 9, 0, 5]], expected: 8 },
    { args: [[1, 3, 2, 4, 3, 5, 4, 6]], expected: 5 },
    { args: [ALWAYS_FALLING], expected: maxProfit(ALWAYS_FALLING) },
    { args: [FALLING_WITH_SWINGS], expected: maxProfit(FALLING_WITH_SWINGS) },
  ],
};
