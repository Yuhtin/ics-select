import type { ProblemSeed } from './types';

// A board written as nine rows of nine characters, separated by "|".
const board = (rows: string): string[][] => rows.split('|').map((row) => row.split(''));

export const validSudoku: ProblemSeed = {
  slug: 'valid-sudoku',
  title: 'Valid Sudoku',
  libraryItem: { title: 'LeetCode 36 — Valid Sudoku', url: 'https://leetcode.com/problems/valid-sudoku/' },
  statement: `Você recebe um tabuleiro de Sudoku de 9 linhas por 9 colunas, parcialmente preenchido. \`board[i][j]\` é a casa da linha \`i\`, coluna \`j\`: um dos caracteres \`"1"\` a \`"9"\` quando a casa está preenchida, ou \`"."\` quando está vazia.

O tabuleiro se divide em nove blocos de 3 por 3 casas, lado a lado, sem sobreposição: o primeiro bloco ocupa as linhas 0 a 2 e as colunas 0 a 2, o seguinte ocupa as mesmas linhas e as colunas 3 a 5, e assim por diante.

O tabuleiro é válido quando nenhum dígito aparece duas vezes na mesma linha, na mesma coluna ou no mesmo bloco.

Só as casas preenchidas contam. As casas vazias não entram em conflito com nada, e você não precisa descobrir se o tabuleiro tem solução: um tabuleiro sem repetições é válido mesmo que seja impossível completá-lo.

Devolva \`True\` se o tabuleiro é válido e \`False\` se não é.

## Restrições

- \`len(board) == 9\` e \`len(board[i]) == 9\`
- Cada casa é um dos caracteres \`"1"\` a \`"9"\` ou \`"."\`.`,
  functionName: 'is_valid_sudoku',
  params: [{ name: 'board', type: 'list[list[str]]' }],
  returnType: 'bool',
  starterCode: `def is_valid_sudoku(board: list[list[str]]) -> bool:
    # Write your solution here
    pass`,
  comparison: 'EXACT',
  harness: 'FUNCTION',
  wave: 1,
  hints: [
    'São três verificações independentes: linhas, colunas e blocos. Um tabuleiro pode passar em duas delas e falhar só na terceira.',
    'Para saber se um dígito já apareceu em um grupo, guarde os dígitos vistos em um conjunto por grupo: nove conjuntos para as linhas, nove para as colunas e nove para os blocos.',
    'Falta dizer a qual bloco a casa da linha `i`, coluna `j` pertence. A divisão inteira por 3 leva as linhas 0 a 2 para a faixa 0, as linhas 3 a 5 para a faixa 1 e as linhas 6 a 8 para a faixa 2; o mesmo vale para as colunas. O par formado pelas duas faixas identifica o bloco.',
  ],
  solutionCode: `def is_valid_sudoku(board: list[list[str]]) -> bool:
    rows = [set() for _ in range(9)]
    cols = [set() for _ in range(9)]
    boxes = [set() for _ in range(9)]
    for i in range(9):
        for j in range(9):
            digit = board[i][j]
            if digit == ".":
                continue
            box = (i // 3) * 3 + j // 3
            if digit in rows[i] or digit in cols[j] or digit in boxes[box]:
                return False
            rows[i].add(digit)
            cols[j].add(digit)
            boxes[box].add(digit)
    return True
`,
  solutionExplanation: `Cada casa preenchida pertence a três grupos ao mesmo tempo: a sua linha, a sua coluna e o seu bloco. O tabuleiro é válido quando nenhum grupo recebe o mesmo dígito duas vezes.

Mantemos um conjunto de dígitos já vistos para cada um dos 27 grupos e percorremos o tabuleiro uma única vez. Para cada casa preenchida, se o dígito já está no conjunto da linha, da coluna ou do bloco, há uma repetição e a resposta é \`False\`. Se não está, ele entra nos três conjuntos. As casas vazias são puladas: o caractere \`"."\` nunca entra em um conjunto.

O bloco da casa \`(i, j)\` sai de duas divisões inteiras: \`i // 3\` diz em qual das três faixas horizontais a casa está e \`j // 3\` diz em qual das três faixas verticais. Numerando os blocos de 0 a 8, da esquerda para a direita e de cima para baixo, o bloco é \`(i // 3) * 3 + j // 3\`.

O tabuleiro tem tamanho fixo, 81 casas, então tempo e espaço são constantes. Para um tabuleiro de lado \`n\`, a mesma ideia custa \`O(n²)\` de tempo e de espaço.`,
  examples: [
    { args: [board('.........|.78..9...|.4.....78|.85.1.7.6|.3.58.219|..963748.|.54.93...|.........|..2..8.54')], expected: true },
    { args: [board('6........|248.5..1.|.97......|.....25..|...586...|.29..5.4.|......753|.75..18.9|9.2......')], expected: false },
    { args: [board('12345678.|.........|.........|..5......|.........|........9|.........|....2....|6........')], expected: true },
  ],
  battery: [
    // Valid boards: empty, complete, one digit, partly filled, and without a completion.
    { args: [board('.........|.........|.........|.........|.........|.........|.........|.........|.........')], expected: true },
    { args: [board('839142765|756398241|214567893|475836912|921754638|683219457|568923174|392471586|147685329')], expected: true },
    { args: [board('672195384|348267915|951834627|835426179|197583246|264719853|423671598|716958432|589342761')], expected: true },
    { args: [board('.........|.........|.........|.........|.........|.........|.........|.........|........9')], expected: true },
    { args: [board('.7.6..9..|9.....6..|.8..3....|...3...6.|.6.18....|..2..6...|2........|.....3..4|..9......')], expected: true },
    { args: [board('97812.4.3|.458..6.2|2..5.4.89|...4.927.|127.539.8|.947..3.5|71.2.5..4|48.9.1.2.|65.34....')], expected: true },
    { args: [board('98.12..3.|.61.3..9.|345798.21|...245783|..23...69|8.39..542|5.6473918|1.865237.|.34819.56')], expected: true },
    { args: [board('4726.5938|.8.47256.|6153.9.47|93.248756|24.5.7193|567931824|196823475|823.54619|75.1.6382')], expected: true },
    { args: [board('......9..|..9......|.....9...|9........|........9|....9....|.......9.|...9.....|.9.......')], expected: true },
    { args: [board('.......12|2.1......|...21....|.1..2....|..2...1..|.....1.2.|12.......|......2.1|...1.2...')], expected: true },
    { args: [board('.......1.|....2....|....3....|....4....|....5....|....6....|....7....|....8....|....9....')], expected: true },
    // Complete boards broken in boxes only, columns only, rows only, or everywhere.
    { args: [board('731495862|315964728|287153649|496872531|549286173|628317954|154629387|962738415|873541296')], expected: false },
    { args: [board('724518639|345276918|152439876|631782495|873195264|917364582|498623157|586941723|269857341')], expected: false },
    { args: [board('123456789|234567891|345678912|456789123|567891234|678912345|789123456|891234567|912345678')], expected: false },
    { args: [board('417369825|417369825|417369825|417369825|417369825|417369825|417369825|417369825|417369825')], expected: false },
    { args: [board('444444444|111111111|777777777|333333333|666666666|999999999|888888888|222222222|555555555')], expected: false },
    { args: [board('982564173|564137928|137982546|871692345|345817629|629354871|496753281|218496735|753218469')], expected: false },
    { args: [board('846517362|517239195|239846478|754921239|921683846|683754517|478195683|362478754|195362921')], expected: false },
    { args: [board('745892136|928136574|361574892|592683417|174259683|836417259|459328761|283761945|617945327')], expected: false },
    // One digit repeated in a row and nowhere else: one board per row.
    { args: [board('91..9..62|267....4.|.4....51.|...637.5.|1584.93..|...185.9.|58.96....|7....8..9|.2...3...')], expected: false },
    { args: [board('..1.....9|56.9..4.6|2.36415..|.1..9...3|.341...28|9..3.....|.26....95|.5.2..17.|14..8....')], expected: false },
    { args: [board('..498.2..|..35.24..|....133.9|..135....|35....1.4|.7....8..|13..2...6|..56479..|6..139.2.')], expected: false },
    { args: [board('....169.5|.9.3.74.1|....5.378|..22.5789|5.....6..|8.96..254|4.6..9..7|9...73.46|.1..64...')], expected: false },
    { args: [board('...4.35.8|..41...29|...2.6.47|19....83.|.8.56..62|..6......|..7.3.2..|52....183|3...5.4.6')], expected: false },
    { args: [board('.6.8..3.1|..3..9...|.........|......5.3|...9....7|9.438...9|631492..5|....781.6|....312.4')], expected: false },
    { args: [board('6.....41.|93.1456..|4......37|76..51...|8....3.9.|......76.|2548...5.|.79.....6|386.1...4')], expected: false },
    { args: [board('1...7..2.|........1|52..1...7|....438..|41....2.9|.7...231.|...6..593|.955..76.|2...3..4.')], expected: false },
    { args: [board('..167..58|.......2.|8.3.2....|.87.4.26.|.6.3.7..1|14.....83|.9473681.|.3...8..2|...2946.4')], expected: false },
    // One digit repeated in a column and nowhere else: one board per column.
    { args: [board('.....34.6|1..46.589|..45....7|...63.9..|3.691.75.|14.7...2.|......8..|.6.....75|....5.16.')], expected: false },
    { args: [board('.7..2..1.|.6...175.|..4.7.2.9|43....1.2|2..45...7|....185..|..3.9....|57...23..|62..3497.')], expected: false },
    { args: [board('.8.5.....|...1..7.6|6.....8..|1.....9..|5.98.24.1|....4..3.|......24.|8...1.593|.59......')], expected: false },
    { args: [board('..619.327|7.3....95|...8.....|8.5..9..2|....32..8|23....719|1728..956|.....1.43|348....71')], expected: false },
    { args: [board('32..8.7.5|65.3..94.|...6.7..2|..278....|..8......|..59..8..|8.45...29|5162934.7|2..8.....')], expected: false },
    { args: [board('..4......|3..1..4.5|126.45.3.|..5.....7|8...2....|.....3...|2...3.1.6|........4|9.1..53..')], expected: false },
    { args: [board('....19...|...5....4|5....2...|.4.26..35|.1...38.7|9..8.421.|.....78..|4..1.....|.7.42..5.')], expected: false },
    { args: [board('8...6....|.57.2.614|4....52.8|68..1....|2356....7|7..25.91.|5..9.286.|....8...5|1.......9')], expected: false },
    { args: [board('.......59|.951.3.28|....4.71.|3.64.2..5|9.763..42|8247.....|..93..1.6|..8....35|.7.8.....')], expected: false },
    // One digit repeated in a box, in different rows and columns: two boards per box.
    { args: [board('7...3.6..|173...4.9|265.84...|.948..26.|......178|.........|.3...5.1.|.8..23.9.|6.9...32.')], expected: false },
    { args: [board('4....9...|...24.7..|.5.936...|.8472..5.|5...9....|..1.5....|...46.2..|.......73|.........')], expected: false },
    { args: [board('86...7.23|....658..|.97....68|6...5.3..|...6481.9|.5127....|4.65.....|.8..1...4|712..69..')], expected: false },
    { args: [board('....1.5.8|..5.9..4.|.4.8.....|.6.5.8.29|924..36..|.86.427..|..3..1.56|..86..394|...4...17')], expected: false },
    { args: [board('..4...7..|2..38...9|......5.2|4.852...7|5..73.8..|7..45.1..|.....9.7.|........1|1.....3..')], expected: false },
    { args: [board('29.5..3.6|3.6.8.45.|4...632..|....3.9..|7.....569|..2...7.3|.27.91..5|14.3...27|63.2..1..')], expected: false },
    { args: [board('87.......|5...26...|.42.....5|26.8.3..9|.....9...|9.7.1.843|436......|.9..5136.|.23..4..7')], expected: false },
    { args: [board('68...5...|..1.4....|..9.12...|.4....1..|89.15...3|..542.9..|.5.271...|....6...1|.2.63..8.')], expected: false },
    { args: [board('639..5...|....2439.|142...58.|.9......4|5864.2.1.|...3....5|863.5..29|........2|....4....')], expected: false },
    { args: [board('7316.92.8|2....3...|..3......|......1..|......864|.641.....|38.97....|45.3.89..|..74...8.')], expected: false },
    { args: [board('..3...71.|.2..7....|8..7.....|.69.....1|.7.......|.3.6.4..2|7..9...56|.91.4.28.|6...2..9.')], expected: false },
    { args: [board('....6....|.79.5.3..|..8....43|.17......|9.....1..|........9|7........|...5...6.|2..13....')], expected: false },
    { args: [board('....459.1|..59...2.|..18.....|.6.......|.7..5....|..6.19...|5.4.6.7..|....8...3|........4')], expected: false },
    { args: [board('.5...6...|.3..529..|..1......|....678..|.......5.|...7...9.|37.8451..|.....97..|91....4.5')], expected: false },
    { args: [board('3......81|.........|7.1.....4|8..1..923|..72..849|..3...6..|2......9.|.........|..5.18...')], expected: false },
    { args: [board('.6......9|.........|...8..2.5|..71..3..|....38.54|......6..|3.8.5.9..|.3......7|......8..')], expected: false },
    { args: [board('.........|.5.6..81.|.......46|....1....|....4....|..2.....8|...927...|......9..|4...9....')], expected: false },
    { args: [board('.....93..|.....2...|..1...826|6....1...|7.......4|....2..6.|...5...3.|......1.3|.......4.')], expected: false },
    // Boards with only two filled cells.
    { args: [board('5.......5|.........|.........|.........|.........|.........|.........|.........|.........')], expected: false },
    { args: [board('....1....|.........|.........|.........|.........|.........|.........|.........|....1....')], expected: false },
    { args: [board('.........|.........|.........|.........|.........|.........|......9..|.........|........9')], expected: false },
    { args: [board('.........|.........|.........|...3.....|.....3...|.........|.........|.........|.........')], expected: false },
    { args: [board('.........|.........|..7......|...7.....|.........|.........|.........|.........|.........')], expected: true },
    { args: [board('.....4...|.........|.........|.........|.........|4........|.........|.........|.........')], expected: true },
    { args: [board('.........|.........|.........|.........|....88...|.........|.........|.........|.........')], expected: false },
    { args: [board('.........|.........|.........|.........|.........|.........|.........|.2.......|.2.......')], expected: false },
    { args: [board('.........|...6.....|.........|.6.......|.........|.........|.........|.........|.........')], expected: true },
    { args: [board('.........|.........|.....9...|.....9...|.........|.........|.........|.........|.........')], expected: false },
    { args: [board('.........|.........|.........|.........|.........|..11.....|.........|.........|.........')], expected: false },
  ],
};
