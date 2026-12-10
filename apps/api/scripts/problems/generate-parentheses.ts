import type { ProblemSeed } from './types';

// Every well-formed sequence of `n` pairs, used to derive the expected output.
function wellFormed(n: number): string[] {
  const sequences: string[] = [];
  const extend = (text: string, opened: number, closed: number): void => {
    if (closed === n) {
      sequences.push(text);
      return;
    }
    if (opened < n) extend(`${text}(`, opened + 1, closed);
    if (closed < opened) extend(`${text})`, opened, closed + 1);
  };
  extend('', 0, 0);
  return sequences;
}

export const generateParentheses: ProblemSeed = {
  slug: 'generate-parentheses',
  title: 'Generate Parentheses',
  libraryItem: { title: 'LeetCode 22 — Generate Parentheses', url: 'https://leetcode.com/problems/generate-parentheses/' },
  statement: `Você recebe um inteiro \`n\`. Monte todas as sequências bem formadas que usam exatamente \`n\` pares de parênteses, isto é, \`n\` caracteres \`(\` e \`n\` caracteres \`)\`.

Uma sequência é bem formada quando cada \`(\` é fechado por um \`)\` que vem depois dele e nenhum \`)\` aparece sem um \`(\` aberto antes. Com dois pares, \`(())\` e \`()()\` são bem formadas; \`())(\` e \`)()(\` não são, embora tenham dois caracteres de cada.

Devolva uma lista de strings com todas as sequências, cada uma exatamente uma vez. A ordem das sequências na lista não importa.

Para \`n = 0\` existe uma única sequência, a string vazia: a resposta é \`[""]\`.

## Restrições

- \`0 <= n <= 9\`

## Para ir além

Gerar todas as strings de \`2n\` parênteses e descartar as mal formadas funciona, mas quase tudo o que é gerado vai para o lixo. Consegue construir só as sequências bem formadas, sem nunca escrever um prefixo que não tem conserto?`,
  functionName: 'generate_parenthesis',
  params: [{ name: 'n', type: 'int' }],
  returnType: 'list[str]',
  starterCode: `def generate_parenthesis(n: int) -> list[str]:
    # Write your solution here
    pass`,
  comparison: 'ANY_ORDER_OUTER',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Construa a sequência um caractere por vez, da esquerda para a direita. Em cada posição há no máximo duas escolhas: abrir ou fechar. A questão é saber quando cada escolha ainda pode levar a uma sequência bem formada.',
    'Bastam dois contadores: quantos `(` e quantos `)` já foram escritos. Abrir é permitido enquanto ainda restam `(` para usar. Fechar é permitido enquanto há algum `(` aberto esperando, ou seja, enquanto foram escritos menos `)` do que `(`.',
    'Escreva uma função recursiva que recebe o prefixo e os dois contadores. Ela tenta cada escolha permitida chamando a si mesma com o prefixo aumentado e, quando o prefixo chega a `2n` caracteres, guarda a sequência. Tome cuidado com atalhos como "pegue as sequências de `n - 1` e embrulhe ou encoste um `()`": eles deixam de fora sequências como `(())(())`.',
  ],
  solutionCode: `def generate_parenthesis(n: int) -> list[str]:
    sequences = []

    def extend(prefix: str, opened: int, closed: int) -> None:
        if closed == n:
            sequences.append(prefix)
            return
        if opened < n:
            extend(prefix + "(", opened + 1, closed)
        if closed < opened:
            extend(prefix + ")", opened, closed + 1)

    extend("", 0, 0)
    return sequences
`,
  solutionExplanation: `A sequência é construída da esquerda para a direita, e a função \`extend\` recebe o que já foi escrito mais dois contadores: quantos \`(\` e quantos \`)\` o prefixo tem. Em cada chamada há até duas continuações:

- abrir um parêntese, se ainda não foram usados os \`n\` disponíveis (\`opened < n\`);
- fechar um parêntese, se existe algum aberto esperando (\`closed < opened\`).

Essas duas regras são exatamente a definição de sequência bem formada aplicada a cada prefixo. Por isso a recursão nunca escreve um prefixo sem conserto, e todo prefixo que ela escreve pode ser completado. Quando \`closed\` chega a \`n\`, todos os pares foram abertos e fechados e a sequência está pronta.

Nenhuma sequência sai repetida: dois caminhos diferentes da recursão se separam em alguma posição, onde um escreveu \`(\` e o outro \`)\`, e portanto produzem strings diferentes. E nenhuma fica de fora: qualquer sequência bem formada respeita as duas regras em todas as posições, logo existe um caminho que a escreve.

A profundidade da recursão é \`2n\`. O tempo é proporcional ao tamanho da resposta: a quantidade de sequências é o \`n\`-ésimo número de Catalan (1, 1, 2, 5, 14, 42, ...), que cresce perto de \`4^n\`, e cada sequência tem \`2n\` caracteres.`,
  examples: [
    { args: [2], expected: ['()()', '(())'] },
    { args: [3], expected: ['()()()', '(())()', '()(())', '(()())', '((()))'] },
  ],
  battery: [
    { args: [0], expected: [''] },
    { args: [1], expected: ['()'] },
    { args: [4], expected: wellFormed(4) },
    { args: [5], expected: wellFormed(5) },
    { args: [6], expected: wellFormed(6) },
    { args: [7], expected: wellFormed(7) },
    { args: [8], expected: wellFormed(8) },
    { args: [9], expected: wellFormed(9) },
  ],
};
