import type { ProblemSeed } from './types';

// A stack evaluation, used to derive the expected output of the generated cases.
function evaluate(tokens: string[]): number {
  const stack: number[] = [];
  for (const token of tokens) {
    if (token !== '+' && token !== '-' && token !== '*' && token !== '/') {
      stack.push(Number(token));
      continue;
    }
    const right = stack.pop() ?? 0;
    const left = stack.pop() ?? 0;
    if (token === '+') stack.push(left + right);
    else if (token === '-') stack.push(left - right);
    else if (token === '*') stack.push(left * right);
    else stack.push(Math.trunc(left / right));
  }
  return stack[0] ?? 0;
}

// 299 tokens that keep a single running value: starting from 7, each step
// writes one number and applies one operation to the value so far. The
// steps take turns adding, doubling, subtracting and dividing by -2.
const RUNNING_VALUE = [
  '7',
  ...Array.from({ length: 149 }, (_, k) => {
    const step = k + 1;
    if (step % 4 === 1) return [String(step), '+'];
    if (step % 4 === 2) return ['2', '*'];
    if (step % 4 === 3) return [String(((step * 3) % 197) + 1), '-'];
    return ['-2', '/'];
  }).flat(),
];

// 150 numbers followed by 149 operators: nothing can be computed before the
// last number has been read.
const NUMBERS_FIRST = [
  ...Array.from({ length: 150 }, (_, i) => String(((i * 37) % 41) - 20)),
  ...Array.from({ length: 149 }, (_, i) => (i % 3 === 0 ? '-' : '+')),
];

// 150 numbers combined two by two, then the results two by two, and so on:
// products at the bottom, sums and differences above them.
function combined(from: number, to: number, level: number): string[] {
  if (to - from === 1) return [String(((from * 53) % 19) - 9)];
  const middle = Math.floor((from + to) / 2);
  const operator = to - from === 2 ? '*' : level % 2 === 0 ? '+' : '-';
  return [...combined(from, middle, level + 1), ...combined(middle, to, level + 1), operator];
}
const TWO_BY_TWO = combined(0, 150, 0);

export const evaluateReversePolishNotation: ProblemSeed = {
  slug: 'evaluate-reverse-polish-notation',
  title: 'Evaluate Reverse Polish Notation',
  libraryItem: {
    title: 'LeetCode 150 — Evaluate Reverse Polish Notation',
    url: 'https://leetcode.com/problems/evaluate-reverse-polish-notation/',
  },
  statement: `Na notação polonesa reversa, o operador vem depois dos dois valores em que ele atua, e não entre eles. A conta \`(7 - 2) * 4\` se escreve \`7 2 - 4 *\`: primeiro \`7 2 -\` dá \`5\`, depois \`5 4 *\` dá \`20\`. Parênteses não são necessários, porque a ordem dos itens já diz o que é calculado primeiro.

Você recebe a lista \`tokens\`, com os itens de uma expressão nessa notação, na ordem em que estão escritos. Cada item é uma string: um número inteiro, como \`"42"\` ou \`"-7"\`, ou um dos operadores \`"+"\`, \`"-"\`, \`"*"\` e \`"/"\`. Devolva o valor da expressão, como inteiro.

Um operador atua sobre os dois valores mais recentes que ainda não foram usados, e o resultado toma o lugar deles. O valor que apareceu primeiro fica à esquerda: \`a b -\` é \`a - b\`, e \`a b /\` é \`a / b\`.

A divisão é inteira e descarta a parte fracionária, arredondando em direção a zero: \`7 / 2\` dá \`3\` e \`-7 / 2\` dá \`-3\`, não \`-4\`. Atenção: o operador \`//\` do Python arredonda para baixo, o que dá outro resultado quando o quociente é negativo.

A expressão é sempre válida: todo operador encontra dois valores, no fim sobra exatamente um valor, e nunca há divisão por zero.

## Restrições

- \`1 <= len(tokens) <= 300\`
- Cada número está entre \`-500\` e \`500\`.
- O resultado de cada operação, do começo ao fim da conta, fica entre \`-10^9\` e \`10^9\`.`,
  functionName: 'eval_rpn',
  params: [{ name: 'tokens', type: 'list[str]' }],
  returnType: 'int',
  starterCode: `def eval_rpn(tokens: list[str]) -> int:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Leia os itens da esquerda para a direita. Um número ainda não pode ser usado quando aparece: ele fica esperando um operador. Quando o operador chega, quais dos valores que estão esperando ele usa?',
    'Ele usa os dois mais recentes, e o resultado volta a esperar como um valor novo. "O mais recente sai primeiro" é o comportamento de uma pilha.',
    'Dois cuidados ao desempilhar. O primeiro valor que sai da pilha é o da direita da conta, o segundo é o da esquerda: isso muda o resultado de `-` e de `/`. E `"-7"` é um número, não o operador `-`: compare o item inteiro com os quatro operadores em vez de olhar só o primeiro caractere.',
    'Para a divisão, calcule o quociente dos valores absolutos e ponha o sinal depois: negativo quando os dois valores têm sinais diferentes.',
  ],
  solutionCode: `def eval_rpn(tokens: list[str]) -> int:
    stack = []
    for token in tokens:
        if token not in ("+", "-", "*", "/"):
            stack.append(int(token))
            continue
        right = stack.pop()
        left = stack.pop()
        if token == "+":
            stack.append(left + right)
        elif token == "-":
            stack.append(left - right)
        elif token == "*":
            stack.append(left * right)
        else:
            quotient = abs(left) // abs(right)
            if (left < 0) != (right < 0):
                quotient = -quotient
            stack.append(quotient)
    return stack[0]
`,
  solutionExplanation: `Percorremos os itens da esquerda para a direita com uma pilha de valores. Um número é empilhado. Um operador desempilha dois valores, faz a conta e empilha o resultado, que passa a valer como um número qualquer para os operadores seguintes. Como a expressão é válida, no fim a pilha tem um único valor: a resposta.

A ordem em que os valores saem importa. O topo da pilha é o valor mais recente, que fica à direita do operador; o que sai em seguida fica à esquerda. Para \`+\` e \`*\` tanto faz, mas trocar os dois muda o resultado de \`-\` e de \`/\`.

Para separar números de operadores, o item inteiro é comparado com os quatro operadores. Olhar só o primeiro caractere confundiria \`"-7"\` com uma subtração.

A divisão precisa arredondar em direção a zero. O operador \`//\` arredonda para baixo, o que só coincide quando o quociente não é negativo. Por isso a conta é feita com os valores absolutos, em que as duas formas de arredondar são iguais, e o sinal é aplicado depois: negativo quando exatamente um dos dois valores é negativo.

Tempo \`O(n)\`: cada item é processado uma vez, com operações de pilha de custo constante. Espaço \`O(n)\` para a pilha, que no pior caso guarda todos os números antes do primeiro operador.`,
  examples: [
    { args: [['7', '2', '-', '4', '*']], expected: 20 },
    { args: [['-7', '2', '/']], expected: -3 },
    { args: [['3', '10', '4', '-', '*', '-5', '+']], expected: 13 },
  ],
  battery: [
    { args: [['5']], expected: 5 },
    { args: [['-5']], expected: -5 },
    { args: [['0']], expected: 0 },
    { args: [['142']], expected: 142 },
    { args: [['1', '2', '+']], expected: 3 },
    { args: [['1', '2', '-']], expected: -1 },
    { args: [['2', '1', '-']], expected: 1 },
    { args: [['6', '3', '/']], expected: 2 },
    { args: [['3', '6', '/']], expected: 0 },
    { args: [['7', '2', '/']], expected: 3 },
    { args: [['7', '-2', '/']], expected: -3 },
    { args: [['-7', '-2', '/']], expected: 3 },
    { args: [['-6', '3', '/']], expected: -2 },
    { args: [['6', '-3', '/']], expected: -2 },
    { args: [['-1', '2', '/']], expected: 0 },
    { args: [['1', '-2', '/']], expected: 0 },
    { args: [['0', '-5', '/']], expected: 0 },
    { args: [['-8', '3', '/']], expected: -2 },
    { args: [['8', '-3', '/']], expected: -2 },
    { args: [['-9', '4', '/']], expected: -2 },
    { args: [['-5', '2', '/']], expected: -2 },
    { args: [['2', '3', '*']], expected: 6 },
    { args: [['-2', '3', '*']], expected: -6 },
    { args: [['-3', '-4', '*']], expected: 12 },
    { args: [['9', '-4', '-']], expected: 13 },
    { args: [['-9', '-4', '+']], expected: -13 },
    { args: [['2', '3', '4', '+', '*']], expected: 14 },
    { args: [['2', '3', '+', '4', '*']], expected: 20 },
    { args: [['2', '3', '4', '*', '+']], expected: 14 },
    { args: [['10', '2', '3', '-', '-']], expected: 11 },
    { args: [['10', '2', '-', '3', '-']], expected: 5 },
    { args: [['100', '5', '/', '2', '/']], expected: 10 },
    { args: [['100', '5', '2', '/', '/']], expected: 50 },
    { args: [['1', '2', '3', '4', '5', '+', '+', '+', '+']], expected: 15 },
    { args: [['1', '2', '+', '3', '+', '4', '+', '5', '+']], expected: 15 },
    { args: [['4', '-3', '-', '-2', '*']], expected: -14 },
    { args: [['15', '4', '/', '-2', '*', '7', '/']], expected: 0 },
    { args: [['1', '7', '-', '2', '/']], expected: -3 },
    { args: [['1', '8', '-', '2', '/']], expected: -3 },
    { args: [['3', '4', '-', '5', '6', '-', '*']], expected: 1 },
    { args: [['12', '5', '-', '-3', '/']], expected: -2 },
    { args: [['7', '7', '-', '3', '/']], expected: 0 },
    { args: [['13', '-200', '/']], expected: 0 },
    { args: [['-13', '200', '/']], expected: 0 },
    { args: [['-200', '-200', '*', '200', '*']], expected: 8000000 },
    { args: [['200', '200', '*', '200', '*', '125', '*']], expected: 1000000000 },
    { args: [['-200', '200', '*', '200', '*', '125', '*']], expected: -1000000000 },
    { args: [['20', '3', '/', '3', '/']], expected: 2 },
    { args: [['-20', '3', '/', '3', '/']], expected: -2 },
    { args: [['9', '2', '/', '9', '-2', '/', '+']], expected: 0 },
    { args: [['6', '1', '2', '+', '4', '*', '+', '5', '-']], expected: 13 },
    { args: [['8', '3', '5', '-', '/', '3', '/']], expected: -1 },
    { args: [['2', '9', '-', '3', '5', '-', '/']], expected: 3 },
    { args: [['50', '7', '/', '7', '*']], expected: 49 },
    { args: [['-50', '7', '/', '7', '*']], expected: -49 },
    { args: [['1', '1', '-', '9', '*']], expected: 0 },
    { args: [['17', '5', '3', '-', '/', '4', '1', '-', '/']], expected: 2 },
    { args: [['-11', '3', '/', '-11', '-3', '/', '-', '11', '-3', '/', '-']], expected: -3 },
    { args: [['1', '200', '200', '*', '/']], expected: 0 },
    { args: [['-1', '200', '200', '*', '/']], expected: 0 },
    { args: [['3', '500', '500', '*', '/', '7', '+']], expected: 7 },
    { args: [['500', '500', '*', '500', '*', '8', '*']], expected: 1000000000 },
    { args: [['-500', '500', '*', '500', '*', '8', '*']], expected: -1000000000 },
    { args: [['500', '-500', '-', '-500', '/']], expected: -2 },
    { args: [RUNNING_VALUE], expected: evaluate(RUNNING_VALUE) },
    { args: [NUMBERS_FIRST], expected: evaluate(NUMBERS_FIRST) },
    { args: [TWO_BY_TWO], expected: evaluate(TWO_BY_TWO) },
  ],
};
