import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags } from '@lezer/highlight';

type SyntaxTree = ReturnType<typeof syntaxTree>;
type TreeNode = SyntaxTree['topNode'];

/**
 * Categories the Python grammar does not tag on its own: it emits one tag for
 * every name, so type annotations, builtins, decorators, `self` and docstrings
 * are told apart here, from the position and the text of each node. A name the
 * code binds itself (`max = 3`, a parameter called `id`) is left plain.
 */
export type SemanticKind = 'type' | 'builtin' | 'self' | 'decorator' | 'docstring' | 'operator' | 'punctuation';

export interface SemanticRange {
  from: number;
  to: number;
  kind: SemanticKind;
}

const words = (list: string) => new Set(list.split(' '));

const BUILTIN_TYPES = words(
  'int str float bool list dict set tuple frozenset bytes bytearray complex object type range slice memoryview ' +
    'Exception BaseException StopIteration StopAsyncIteration KeyboardInterrupt GeneratorExit SystemExit',
);
const EXCEPTION_NAME = /^[A-Z]\w*(Error|Warning)$/;

const BUILTIN_FUNCTIONS = words(
  'abs aiter all anext any ascii bin breakpoint callable chr classmethod compile delattr dir divmod enumerate eval ' +
    'exec filter format getattr globals hasattr hash help hex id input isinstance issubclass iter len locals map max ' +
    'min next oct open ord pow print property repr reversed round setattr sorted staticmethod sum super vars zip ' +
    '__import__ __name__ __file__ __doc__ NotImplemented',
);

const SELF_NAMES = words('self cls');

/** Nodes an annotation is built from, between the name and its `TypeDef`. */
const ANNOTATION_NODES = words('MemberExpression Subscript BinaryExpression ArrayExpression TupleExpression ParenthesizedExpression');

function inAnnotation(node: TreeNode): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.name === 'TypeDef') return true;
    if (!ANNOTATION_NODES.has(parent.name)) return false;
  }
  return false;
}

/** A plain base in `class A(Base)`: not `metaclass=Meta`, `*bases` or `**kw`. */
function isBaseClass(node: TreeNode): boolean {
  const list = node.parent;
  if (list?.name !== 'ArgList' || list.parent?.name !== 'ClassDefinition') return false;
  const before = node.prevSibling?.name;
  return node.nextSibling?.name !== 'AssignOp' && before !== 'AssignOp' && before !== '*' && before !== '**';
}

const STRING_PREFIX = /^[a-zA-Z]*/;
const DOCUMENTED = words('FunctionDefinition ClassDefinition');

/** A text literal that is the first statement of a module, a class or a function. */
function isDocstring(node: TreeNode, text: string): boolean {
  if (/b/i.test(STRING_PREFIX.exec(text)![0])) return false;
  const statement = node.parent;
  if (statement?.name !== 'ExpressionStatement' || statement.firstChild?.to !== statement.lastChild?.to) return false;
  const body = statement.parent;
  if (!body) return false;
  const owner = body.name === 'Script' ? body : body.name === 'Body' ? body.parent : null;
  if (!owner || (owner !== body && !DOCUMENTED.has(owner.name))) return false;
  let previous = statement.prevSibling;
  while (previous?.name === 'Comment') previous = previous.prevSibling;
  return previous === null || previous.name === ':';
}

/** Nodes a name can sit in while still being a target: `a, (b, c) = ...`, `[a, b] = ...`. */
const PATTERN_NODES = words('TupleExpression ArrayExpression ParenthesizedExpression CapturePattern SequencePattern');
/** What can stand between `for` and one of its targets. */
const TARGET_SIBLINGS = words(', * VariableName TupleExpression ArrayExpression ParenthesizedExpression');

const hasSibling = (node: TreeNode, name: string, direction: 'prevSibling' | 'nextSibling') => {
  for (let sibling = node[direction]; sibling; sibling = sibling[direction]) if (sibling.name === name) return true;
  return false;
};

/**
 * How a name is used where it stands: `binding` when the code gives it a
 * value there (parameter, assignment, loop, `as`, import, `global`, `del`,
 * `def`, `class`), `label` when it only names something else (keyword
 * argument, module path), null when it is an ordinary reference.
 */
function roleOf(name: TreeNode): 'binding' | 'label' | null {
  let node = name;
  while (node.parent && PATTERN_NODES.has(node.parent.name)) node = node.parent;
  const parent = node.parent;
  if (!parent) return null;
  const direct = node === name;
  const before = node.prevSibling?.name;
  const after = node.nextSibling?.name;
  switch (parent.name) {
    case 'FunctionDefinition':
    case 'ClassDefinition':
      return direct ? 'binding' : null;
    case 'ParamList':
      // A default value is a reference: `def f(key=max)`.
      return direct && before !== 'AssignOp' ? 'binding' : null;
    case 'ArgList':
      return direct && after === 'AssignOp' ? 'label' : null;
    case 'AssignStatement':
      return hasSibling(node, 'AssignOp', 'nextSibling') || after === 'TypeDef' ? 'binding' : null;
    case 'UpdateStatement':
      return hasSibling(node, 'UpdateOp', 'nextSibling') ? 'binding' : null;
    case 'NamedExpression':
      return direct && after === 'AssignOp' ? 'binding' : null;
    case 'ScopeStatement':
    case 'DeleteStatement':
      return 'binding';
    case 'ImportStatement':
      return before === 'as' || hasSibling(node, 'import', 'prevSibling') ? 'binding' : 'label';
    case 'WithStatement':
    case 'TryStatement':
      return before === 'as' ? 'binding' : null;
    case 'MatchClause':
      return name.parent?.name === 'CapturePattern' ? 'binding' : null;
    default: {
      if (parent.name !== 'ForStatement' && !parent.name.endsWith('ComprehensionExpression')) return null;
      let sibling = node.prevSibling;
      while (sibling && TARGET_SIBLINGS.has(sibling.name)) sibling = sibling.prevSibling;
      return sibling?.name === 'for' ? 'binding' : null;
    }
  }
}

const isStandardName = (text: string) => BUILTIN_TYPES.has(text) || BUILTIN_FUNCTIONS.has(text) || EXCEPTION_NAME.test(text);

/** Where each standard name is first given a value of the document's own. */
function findShadows(tree: SyntaxTree, read: (from: number, to: number) => string): Map<string, number> {
  const shadows = new Map<string, number>();
  tree.iterate({
    enter(ref) {
      if (ref.name !== 'VariableName') return;
      const text = read(ref.from, ref.to);
      if (isStandardName(text) && !shadows.has(text) && roleOf(ref.node) === 'binding') shadows.set(text, ref.from);
    },
  });
  return shadows;
}

function classifyName(node: TreeNode, text: string, shadows: Map<string, number>): SemanticKind | null {
  if (SELF_NAMES.has(text)) return 'self';
  if (roleOf(node)) return null;
  if (inAnnotation(node) || isBaseClass(node)) return 'type';
  // Once the document binds the name, it no longer means the standard one.
  if ((shadows.get(text) ?? Infinity) < node.from) return null;
  if (BUILTIN_TYPES.has(text) || EXCEPTION_NAME.test(text)) return 'type';
  if (BUILTIN_FUNCTIONS.has(text)) return 'builtin';
  return null;
}

/** Finds the semantic ranges of a Python tree between `from` and `to`. */
export function classifyPython(
  tree: SyntaxTree,
  read: (from: number, to: number) => string,
  from = 0,
  to = tree.length,
): SemanticRange[] {
  const ranges: SemanticRange[] = [];
  const shadows = findShadows(tree, read);
  let decoratorEnd = -1;
  tree.iterate({
    from,
    to,
    enter(ref) {
      const { name } = ref;
      if (name === 'Decorator') {
        // `@name` and `@module.name`; the call arguments keep their own colours.
        const node = ref.node;
        decoratorEnd = node.getChild('ArgList')?.from ?? node.lastChild?.to ?? node.to;
        ranges.push({ from: ref.from, to: decoratorEnd, kind: 'decorator' });
      } else if (ref.from < decoratorEnd) {
        return;
      } else if (name === 'VariableName') {
        const kind = classifyName(ref.node, read(ref.from, ref.to), shadows);
        if (kind) ranges.push({ from: ref.from, to: ref.to, kind });
      } else if (name === 'PropertyName') {
        if (inAnnotation(ref.node)) ranges.push({ from: ref.from, to: ref.to, kind: 'type' });
      } else if (name === 'String') {
        if (isDocstring(ref.node, read(ref.from, ref.to))) ranges.push({ from: ref.from, to: ref.to, kind: 'docstring' });
      } else if (name === 'TypeDef') {
        // The return arrow is part of the node and has no tag of its own.
        if (read(ref.from, ref.from + 2) === '->') ranges.push({ from: ref.from, to: ref.from + 2, kind: 'operator' });
      } else if (name === ':') {
        ranges.push({ from: ref.from, to: ref.to, kind: 'punctuation' });
      }
    },
  });
  return ranges.sort((a, b) => a.from - b.from || a.to - b.to);
}

export const semanticClass = (kind: SemanticKind) => `cm-py-${kind}`;

const marks: Record<SemanticKind, Decoration> = {
  type: Decoration.mark({ class: semanticClass('type') }),
  builtin: Decoration.mark({ class: semanticClass('builtin') }),
  self: Decoration.mark({ class: semanticClass('self') }),
  decorator: Decoration.mark({ class: semanticClass('decorator') }),
  docstring: Decoration.mark({ class: semanticClass('docstring') }),
  operator: Decoration.mark({ class: semanticClass('operator') }),
  punctuation: Decoration.mark({ class: semanticClass('punctuation') }),
};

function decorate(view: EditorView): DecorationSet {
  const tree = syntaxTree(view.state);
  const read = (from: number, to: number) => view.state.sliceDoc(from, to);
  const found = view.visibleRanges.flatMap(({ from, to }) => classifyPython(tree, read, from, to));
  return Decoration.set(
    found.map(({ from, to, kind }) => marks[kind].range(from, to)),
    true,
  );
}

/** Marks the semantic ranges of the visible code with `cm-py-*` classes. */
export const pythonSemantics = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }
    update(update: ViewUpdate) {
      const reparsed = syntaxTree(update.startState) !== syntaxTree(update.state);
      if (update.docChanged || update.viewportChanged || reparsed) this.decorations = decorate(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

const token = (name: string) => `hsl(var(--${name}))`;

/** Syntax colours. Every one is a theme variable, so light and dark follow the app. */
export const syntaxColor = {
  keyword: token('syntax-keyword'),
  control: token('syntax-control'),
  function: token('syntax-function'),
  builtin: token('syntax-builtin'),
  type: token('syntax-type'),
  property: token('syntax-property'),
  string: token('syntax-string'),
  number: token('syntax-number'),
  decorator: token('syntax-decorator'),
  self: token('syntax-self'),
  comment: token('syntax-comment'),
  operator: token('fg-soft'),
  punctuation: token('syntax-comment'),
} as const;

const highlightStyle = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier], color: syntaxColor.keyword },
  { tag: tags.controlKeyword, color: syntaxColor.control },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: syntaxColor.function },
  { tag: tags.function(tags.definition(tags.variableName)), color: syntaxColor.function, fontWeight: '600' },
  { tag: tags.definition(tags.className), color: syntaxColor.type, fontWeight: '600' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: syntaxColor.type },
  { tag: tags.propertyName, color: syntaxColor.property },
  { tag: [tags.string, tags.special(tags.string)], color: syntaxColor.string },
  { tag: [tags.escape, tags.regexp], color: syntaxColor.number },
  { tag: tags.number, color: syntaxColor.number },
  { tag: [tags.bool, tags.null, tags.atom], color: syntaxColor.number, fontWeight: '600' },
  { tag: tags.comment, color: syntaxColor.comment, fontStyle: 'italic' },
  { tag: tags.operator, color: syntaxColor.operator },
  { tag: [tags.punctuation, tags.bracket], color: syntaxColor.punctuation },
  { tag: tags.meta, color: syntaxColor.decorator },
  { tag: tags.invalid, color: token('danger') },
]);

// The marks sit around or inside the grammar's own spans, so both are styled.
const mark = (kind: SemanticKind) => `.${semanticClass(kind)}, .${semanticClass(kind)} span`;

const semanticTheme = EditorView.theme({
  [mark('type')]: { color: syntaxColor.type },
  [mark('builtin')]: { color: syntaxColor.builtin },
  [mark('self')]: { color: syntaxColor.self, fontStyle: 'italic' },
  [mark('decorator')]: { color: syntaxColor.decorator },
  [mark('docstring')]: { color: syntaxColor.string, fontStyle: 'italic' },
  [mark('operator')]: { color: syntaxColor.operator },
  [mark('punctuation')]: { color: syntaxColor.punctuation },
});

/** Complete Python highlighting: grammar tags plus the semantic marks. */
export const pythonHighlighting = [syntaxHighlighting(highlightStyle), pythonSemantics, semanticTheme];
