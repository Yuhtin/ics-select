import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view';
import { tags } from '@lezer/highlight';

type SyntaxTree = ReturnType<typeof syntaxTree>;
type TreeNode = SyntaxTree['topNode'];

/**
 * Categories the Python grammar does not tag on its own: it emits one tag for
 * every name, so type annotations, builtins, decorators, `self` and docstrings
 * are told apart here, from the position and the text of each node.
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

function isBaseClass(node: TreeNode): boolean {
  const list = node.parent;
  if (list?.name !== 'ArgList' || list.parent?.name !== 'ClassDefinition') return false;
  // `metaclass=Meta` is a keyword argument, not a base.
  return node.nextSibling?.name !== 'AssignOp' && node.prevSibling?.name !== 'AssignOp';
}

/** A string that is the first statement of a module, class or function body. */
function isDocstring(node: TreeNode): boolean {
  const statement = node.parent;
  if (statement?.name !== 'ExpressionStatement' || statement.firstChild?.to !== statement.lastChild?.to) return false;
  if (statement.parent?.name !== 'Body' && statement.parent?.name !== 'Script') return false;
  let previous = statement.prevSibling;
  while (previous?.name === 'Comment') previous = previous.prevSibling;
  return previous === null || previous.name === ':';
}

function classifyName(node: TreeNode, text: string): SemanticKind | null {
  const parent = node.parent?.name;
  if (parent === 'FunctionDefinition' || parent === 'ClassDefinition') return null;
  if (SELF_NAMES.has(text)) return 'self';
  if (inAnnotation(node) || isBaseClass(node)) return 'type';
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
        const kind = classifyName(ref.node, read(ref.from, ref.to));
        if (kind) ranges.push({ from: ref.from, to: ref.to, kind });
      } else if (name === 'PropertyName') {
        if (inAnnotation(ref.node)) ranges.push({ from: ref.from, to: ref.to, kind: 'type' });
      } else if (name === 'String') {
        if (isDocstring(ref.node)) ranges.push({ from: ref.from, to: ref.to, kind: 'docstring' });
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
  comment: token('fg-mute'),
  operator: token('fg-soft'),
  punctuation: token('fg-mute'),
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
