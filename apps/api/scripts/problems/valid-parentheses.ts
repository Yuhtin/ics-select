import type { ProblemSeed } from './types';

export const validParentheses: ProblemSeed = {
  slug: 'valid-parentheses',
  title: 'Valid Parentheses',
  libraryItem: { title: 'LeetCode 20 — Valid Parentheses', url: 'https://leetcode.com/problems/valid-parentheses/' },
  statement: `Você recebe uma string \`s\` formada apenas pelos caracteres \`(\`, \`)\`, \`[\`, \`]\`, \`{\` e \`}\`. Diga se ela está bem formada.

Uma string está bem formada quando dá para juntar todos os símbolos em pares, cada par com uma abertura e, depois dela, um fechamento do mesmo tipo, sem sobrar nenhum símbolo e sem que dois pares se cruzem: um par aberto dentro de outro precisa fechar antes que o de fora feche. Assim, \`([])\` e \`()[]\` estão bem formadas; \`([)]\` não está, porque os dois pares se cruzam.

A string vazia é bem formada.

Devolva \`True\` se a string está bem formada e \`False\` se não está.

## Restrições

- \`0 <= len(s) <= 2 * 10^5\`
- \`s\` só tem os caracteres \`(\`, \`)\`, \`[\`, \`]\`, \`{\` e \`}\`.

## Para ir além

Apagar repetidamente os pares vizinhos \`()\`, \`[]\` e \`{}\` até a string parar de encolher funciona, mas pode custar \`O(n²)\`. Consegue decidir em uma única passada?`,
  functionName: 'is_valid',
  params: [{ name: 's', type: 'str' }],
  returnType: 'bool',
  starterCode: `def is_valid(s: str) -> bool:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Contar quantos símbolos de cada tipo abrem e fecham não basta: em `([)]` as contagens fecham, mas a ordem está errada.',
    'Quando aparece um fechamento, ele precisa combinar com uma abertura específica: a mais recente que ainda não foi fechada. Que estrutura entrega sempre o último item que entrou?',
    'Use uma pilha. Cada abertura entra na pilha. Cada fechamento tira o topo e confere se é a abertura do mesmo tipo. Pense também nos dois casos de borda: um fechamento com a pilha vazia e aberturas que sobram na pilha no fim.',
  ],
  solutionCode: `def is_valid(s: str) -> bool:
    opening = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in s:
        if ch in opening:
            if not stack or stack.pop() != opening[ch]:
                return False
        else:
            stack.append(ch)
    return not stack
`,
  solutionExplanation: `Para os pares não se cruzarem, cada fechamento tem de combinar com a abertura mais recente que ainda não foi fechada: o último que abriu é o primeiro a fechar, exatamente o comportamento de uma pilha. Percorremos a string empilhando cada abertura. Ao encontrar um fechamento, a abertura que ele precisa fechar é a do topo da pilha: se a pilha está vazia, não há o que fechar; se o topo é de outro tipo, a ordem está errada. Nos dois casos a resposta é \`False\`.

O dicionário \`opening\` leva cada fechamento à abertura que combina com ele, o que evita uma sequência de comparações por tipo.

No fim, a string só está bem formada se a pilha ficou vazia: qualquer coisa que sobrou é uma abertura que nunca foi fechada.

Tempo \`O(n)\`: cada caractere entra e sai da pilha no máximo uma vez. Espaço \`O(n)\`: no pior caso, uma string só de aberturas, a pilha guarda todos os caracteres.`,
  examples: [
    { args: ['{[]}()'], expected: true },
    { args: ['{)'], expected: false },
    { args: ['[(])'], expected: false },
  ],
  battery: [
    { args: [''], expected: true },
    { args: ['('], expected: false },
    { args: [')'], expected: false },
    { args: ['()'], expected: true },
    { args: [']['], expected: false },
    { args: ['(()'], expected: false },
    { args: ['())'], expected: false },
    { args: ['(])'], expected: false },
    { args: ['([)]'], expected: false },
    { args: ['([())]'], expected: false },
    { args: ['{[(})]'], expected: false },
    { args: ['(([)])'], expected: false },
    { args: ['{[()()]}'], expected: true },
    { args: ['[]{}()'], expected: true },
    { args: ['((()))]'], expected: false },
    { args: ['{{{{'], expected: false },
    { args: ['([{'.repeat(33_333) + '}])'.repeat(33_333)], expected: true },
    { args: ['([{'.repeat(33_333) + '}])'.repeat(33_332) + '}]]'], expected: false },
  ],
};
