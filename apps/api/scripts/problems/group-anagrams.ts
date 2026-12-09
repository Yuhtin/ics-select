import type { ProblemSeed } from './types';

export const groupAnagrams: ProblemSeed = {
  slug: 'group-anagrams',
  title: 'Group Anagrams',
  libraryItem: { title: 'LeetCode 49 — Group Anagrams', url: 'https://leetcode.com/problems/group-anagrams/' },
  statement: `Duas palavras são anagramas quando uma é formada pelas mesmas letras da outra, cada letra na mesma quantidade, só que em outra ordem: \`amor\` e \`roma\`, por exemplo.

Você recebe uma lista de palavras \`strs\`. Separe as palavras em grupos, de modo que duas palavras fiquem no mesmo grupo exatamente quando forem anagramas uma da outra. Devolva a lista de grupos.

Toda palavra da entrada aparece em algum grupo. Se a mesma palavra aparece mais de uma vez na entrada, ela aparece o mesmo número de vezes no grupo dela. Uma palavra sem nenhum anagrama na lista forma um grupo sozinha.

A ordem não importa: os grupos podem vir em qualquer ordem, e as palavras dentro de cada grupo também.

## Restrições

- \`1 <= len(strs) <= 10^4\`
- \`0 <= len(strs[i]) <= 100\`
- \`strs[i]\` só tem letras minúsculas de \`a\` a \`z\`; a palavra vazia é válida.

## Para ir além

Comparar cada palavra com todas as outras custa \`O(n²)\` comparações. Consegue decidir o grupo de cada palavra olhando só para ela?`,
  functionName: 'group_anagrams',
  params: [{ name: 'strs', type: 'list[str]' }],
  returnType: 'list[list[str]]',
  starterCode: `def group_anagrams(strs: list[str]) -> list[list[str]]:
    # Write your solution here
    pass
`,
  comparison: 'ANY_ORDER_NESTED',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'Dois anagramas têm algo idêntico entre si, mesmo sendo palavras diferentes. O que sobra igual quando você ignora a ordem das letras?',
    'Se você ordenar as letras de `tea` e de `ate`, as duas viram `aet`. Essa forma ordenada serve de "assinatura" do grupo.',
    'Use um dicionário `assinatura -> lista de palavras`. Para cada palavra, calcule a assinatura e acrescente a palavra à lista correspondente. No fim, devolva as listas.',
  ],
  solutionCode: `def group_anagrams(strs: list[str]) -> list[list[str]]:
    groups = {}
    for word in strs:
        key = "".join(sorted(word))
        groups.setdefault(key, []).append(word)
    return list(groups.values())
`,
  solutionExplanation: `Anagramas têm exatamente as mesmas letras, então ordenar as letras de qualquer um deles dá o mesmo resultado. Essa forma ordenada é a chave do grupo: um dicionário leva cada chave à lista das palavras que a produziram, e os valores do dicionário já são a resposta.

Com \`n\` palavras de até \`k\` letras, o tempo é \`O(n · k log k)\`, dominado pela ordenação de cada palavra, e o espaço é \`O(n · k)\`.

Dá para tirar o \`log k\` trocando a chave pela contagem de cada uma das 26 letras (uma tupla de 26 inteiros), o que leva o tempo a \`O(n · k)\`.`,
  examples: [
    {
      args: [['eat', 'tea', 'tan', 'ate', 'nat', 'bat']],
      expected: [['eat', 'tea', 'ate'], ['tan', 'nat'], ['bat']],
    },
    { args: [['']], expected: [['']] },
    { args: [['a']], expected: [['a']] },
  ],
  battery: [
    { args: [['a', 'a']], expected: [['a', 'a']] },
    { args: [['', '']], expected: [['', '']] },
    { args: [['abc', 'def', 'ghi']], expected: [['abc'], ['def'], ['ghi']] },
    {
      args: [['listen', 'silent', 'enlist', 'inlets', 'tinsel']],
      expected: [['listen', 'silent', 'enlist', 'inlets', 'tinsel']],
    },
    {
      args: [['ab', 'ba', 'abc', 'cab', 'bca', 'd']],
      expected: [['ab', 'ba'], ['abc', 'cab', 'bca'], ['d']],
    },
    {
      args: [['aab', 'aba', 'abb', 'bab', 'ab', 'baa']],
      expected: [['aab', 'aba', 'baa'], ['abb', 'bab'], ['ab']],
    },
    { args: [['', 'a', '', 'b', 'a']], expected: [['', ''], ['a', 'a'], ['b']] },
    { args: [['ac', 'bb', 'ca', 'bd', 'cc']], expected: [['ac', 'ca'], ['bb'], ['bd'], ['cc']] },
    {
      args: [['tea', 'eat', 'tea', 'ate', 'eta', 'tea']],
      expected: [['tea', 'eat', 'tea', 'ate', 'eta', 'tea']],
    },
    {
      args: [['a', 'aa', 'aaa', 'aa', 'a', 'aaaa']],
      expected: [['a', 'a'], ['aa', 'aa'], ['aaa'], ['aaaa']],
    },
    {
      args: [['stressed', 'desserts', 'night', 'thing', 'cat', 'act', 'tac', 'dog', 'zzz']],
      expected: [['stressed', 'desserts'], ['night', 'thing'], ['cat', 'act', 'tac'], ['dog'], ['zzz']],
    },
    {
      args: [['abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba', 'abcdefghijklmnopqrstuvwxyy']],
      expected: [['abcdefghijklmnopqrstuvwxyz', 'zyxwvutsrqponmlkjihgfedcba'], ['abcdefghijklmnopqrstuvwxyy']],
    },
  ],
};
