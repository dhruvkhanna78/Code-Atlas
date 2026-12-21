import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/typescript-estree';
import type { CallRecord } from '@code-atlas/shared';

export function extractCalls(
  ast: TSESTree.Program,
  filePath: string,
  nodeToSymbolId: WeakMap<object, string>,
): CallRecord[] {
  const calls: CallRecord[] = [];
  const symbolStack: string[] = [];

  function walk(node: unknown): void {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const typed = node as TSESTree.Node;
    if (typeof typed.type !== 'string') return;

    const pushedSymbolId = nodeToSymbolId.get(typed);
    if (pushedSymbolId) {
      symbolStack.push(pushedSymbolId);
    }

    const currentCallerId =
      symbolStack.length > 0 ? symbolStack[symbolStack.length - 1] : undefined;

    if (typed.type === AST_NODE_TYPES.CallExpression) {
      const callee = typed.callee;
      if (callee.type === AST_NODE_TYPES.Identifier) {
        if (callee.name !== 'require') {
          calls.push({
            filePath,
            callerSymbolId: currentCallerId,
            calleeName: callee.name,
            line: typed.loc.start.line,
          });
        }
      } else if (
        callee.type === AST_NODE_TYPES.MemberExpression &&
        !callee.computed &&
        callee.property.type === AST_NODE_TYPES.Identifier
      ) {
        const objectName =
          callee.object.type === AST_NODE_TYPES.Identifier
            ? callee.object.name
            : callee.object.type === AST_NODE_TYPES.ThisExpression
              ? 'this'
              : undefined;
        calls.push({
          filePath,
          callerSymbolId: currentCallerId,
          calleeName: callee.property.name,
          objectName,
          line: typed.loc.start.line,
        });
      }
    } else if (typed.type === AST_NODE_TYPES.NewExpression) {
      if (typed.callee.type === AST_NODE_TYPES.Identifier) {
        calls.push({
          filePath,
          callerSymbolId: currentCallerId,
          calleeName: typed.callee.name,
          line: typed.loc.start.line,
        });
      }
    }

    for (const key of Object.keys(typed)) {
      if (key === 'loc' || key === 'range' || key === 'parent') continue;
      walk((typed as unknown as Record<string, unknown>)[key]);
    }

    if (pushedSymbolId) {
      symbolStack.pop();
    }
  }

  walk(ast);
  return calls;
}
