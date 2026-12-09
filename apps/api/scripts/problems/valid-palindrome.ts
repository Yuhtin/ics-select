import type { ProblemSeed } from './types';

export const validPalindrome: ProblemSeed = {
  slug: 'valid-palindrome',
  title: 'Valid Palindrome',
  libraryItem: { title: 'LeetCode 125 — Valid Palindrome', url: 'https://leetcode.com/problems/valid-palindrome/' },
  statement: `Você recebe uma string \`s\`. Descarte tudo o que não for letra ou dígito, troque cada letra maiúscula pela minúscula correspondente e diga se o que sobrou é um palíndromo: um texto que fica igual quando lido de trás para frente.

Dígitos fazem parte do texto, do mesmo jeito que as letras. Se não sobrar nenhum caractere, o resultado é o texto vazio, que é palíndromo.

Devolva \`True\` se for palíndromo e \`False\` se não for.

## Restrições

- \`0 <= len(s) <= 2 * 10^5\`
- \`s\` tem apenas caracteres ASCII imprimíveis: letras sem acento, dígitos, espaços e sinais de pontuação.

## Para ir além

Montar uma segunda string só com os caracteres que contam e comparar com o inverso dela usa \`O(n)\` de memória extra. Consegue decidir com \`O(1)\` de memória extra, sem criar outra string?`,
  functionName: 'is_palindrome',
  params: [{ name: 's', type: 'str' }],
  returnType: 'bool',
  starterCode: `def is_palindrome(s: str) -> bool:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'São dois problemas em um: decidir quais caracteres contam e comparar o texto com o inverso dele. O método `isalnum()` diz se um caractere é letra ou dígito, e `lower()` cuida das maiúsculas.',
    'Um palíndromo é simétrico: o primeiro caractere que conta é igual ao último, o segundo é igual ao penúltimo, e assim por diante. Dá para conferir isso sem montar o texto filtrado.',
    'Use dois índices, um em cada ponta de `s`, andando em direção ao meio. Quando um deles está em um caractere que não conta, avance só esse índice. Quando os dois estão em caracteres que contam, compare em minúsculas: se forem diferentes, não é palíndromo.',
  ],
  solutionCode: `def is_palindrome(s: str) -> bool:
    left, right = 0, len(s) - 1
    while left < right:
        if not s[left].isalnum():
            left += 1
        elif not s[right].isalnum():
            right -= 1
        elif s[left].lower() != s[right].lower():
            return False
        else:
            left += 1
            right -= 1
    return True
`,
  solutionExplanation: `Dois índices começam nas pontas da string e andam em direção ao meio. Se o da esquerda está em um caractere que não é letra nem dígito, ele avança sozinho; o mesmo vale para o da direita. Quando os dois estão em caracteres que contam, comparamos em minúsculas: uma diferença já decide \`False\`; se forem iguais, os dois índices andam.

Quando os índices se encontram, todos os pares simétricos foram conferidos e o texto é palíndromo. Uma string vazia ou só com pontuação nunca chega a comparar nada e devolve \`True\`, como o enunciado pede.

Tempo \`O(n)\`: cada passo do laço move pelo menos um dos índices. Espaço extra \`O(1)\`.

Filtrar os caracteres em uma nova string e compará-la com o inverso (\`t == t[::-1]\`) também é \`O(n)\` de tempo e mais curto de escrever, mas usa \`O(n)\` de memória extra.`,
  examples: [
    { args: ['Socorram-me, subi no onibus em Marrocos!'], expected: true },
    { args: ['Turma de 2026'], expected: false },
    { args: ['12/02/2021'], expected: true },
  ],
  battery: [
    { args: [''], expected: true },
    { args: ['a'], expected: true },
    { args: [' '], expected: true },
    { args: ['.,!?'], expected: true },
    { args: ['ab'], expected: false },
    { args: ['Aa'], expected: true },
    { args: ['0P'], expected: false },
    { args: ['ab_a'], expected: true },
    { args: ['ab,,,a'], expected: true },
    { args: ['A1b2B1a'], expected: true },
    { args: ['Roma me tem amor?'], expected: true },
    { args: ['x: 10 = 01 :y'], expected: false },
    { args: ['Ab'.repeat(50_000) + 'bA'.repeat(50_000)], expected: true },
    { args: ['a, '.repeat(30_000) + 'x y' + ' ,a'.repeat(30_000)], expected: false },
  ],
};
