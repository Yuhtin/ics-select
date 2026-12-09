import type { ProblemSeed } from './types';

export const validAnagram: ProblemSeed = {
  slug: 'valid-anagram',
  title: 'Valid Anagram',
  libraryItem: { title: 'LeetCode 242 — Valid Anagram', url: 'https://leetcode.com/problems/valid-anagram/' },
  statement: `Você recebe duas strings, \`s\` e \`t\`. Diga se \`t\` é um anagrama de \`s\`: se dá para formar \`t\` usando exatamente as mesmas letras de \`s\`, cada uma a mesma quantidade de vezes, em qualquer ordem.

Devolva \`True\` se for anagrama e \`False\` se não for.

## Restrições

- \`1 <= len(s), len(t) <= 5 * 10^4\`
- \`s\` e \`t\` têm apenas letras minúsculas de \`a\` a \`z\`.

## Para ir além

Ordenar as duas strings e comparar funciona, mas custa \`O(n log n)\`. Consegue decidir em uma passada por cada string?`,
  functionName: 'is_anagram',
  params: [
    { name: 's', type: 'str' },
    { name: 't', type: 'str' },
  ],
  returnType: 'bool',
  starterCode: `def is_anagram(s: str, t: str) -> bool:
    # Write your solution here
    pass
`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Se os tamanhos são diferentes, a resposta já é `False`. Vale checar isso antes de qualquer outra coisa.',
    'Duas strings são anagramas quando cada letra aparece a mesma quantidade de vezes nas duas. A ordem não importa, só a contagem.',
    'Conte as letras de `s` em um dicionário `letra -> quantidade`. Depois percorra `t` descontando: se alguma letra faltar ou ficar negativa, não é anagrama.',
  ],
  solutionCode: `def is_anagram(s: str, t: str) -> bool:
    if len(s) != len(t):
        return False
    count = {}
    for ch in s:
        count[ch] = count.get(ch, 0) + 1
    for ch in t:
        left = count.get(ch, 0)
        if left == 0:
            return False
        count[ch] = left - 1
    return True
`,
  solutionExplanation: `Anagrama é uma questão de contagem: a ordem das letras não importa, só quantas vezes cada uma aparece.

Primeiro, tamanhos diferentes já decidem \`False\`. Depois contamos as letras de \`s\` em um dicionário e percorremos \`t\` descontando uma unidade por letra. Se \`t\` pedir uma letra que já zerou (ou que nunca existiu), não é anagrama. Como os tamanhos são iguais, chegar ao fim sem faltar nada garante que todas as contagens fecharam em zero.

Tempo \`O(n)\`: uma passada em cada string, com consulta e atualização em \`O(1)\`. Espaço \`O(1)\`: o dicionário guarda no máximo 26 letras, não importa o tamanho da entrada. Ordenar as duas strings também resolve, mas custa \`O(n log n)\`.`,
  examples: [
    { args: ['anagram', 'nagaram'], expected: true },
    { args: ['rat', 'car'], expected: false },
    { args: ['amor', 'roma'], expected: true },
  ],
  battery: [
    { args: ['a', 'a'], expected: true },
    { args: ['a', 'b'], expected: false },
    { args: ['ab', 'a'], expected: false },
    { args: ['a', 'ab'], expected: false },
    { args: ['aacc', 'ccac'], expected: false },
    { args: ['listen', 'silent'], expected: true },
    { args: ['aabb', 'abab'], expected: true },
    { args: ['aab', 'abb'], expected: false },
    { args: ['abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba'], expected: true },
    { args: ['abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcbb'], expected: false },
    { args: ['ab'.repeat(25000), 'ba'.repeat(25000)], expected: true },
    { args: ['ab'.repeat(25000), 'ba'.repeat(24999) + 'bb'], expected: false },
  ],
};
