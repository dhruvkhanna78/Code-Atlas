import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/typescript-estree';
import type { ImportRecord, ImportSpecifier } from '@code-atlas/shared';

function visitAst(node: unknown, visitor: (n: TSESTree.Node) => void): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const item of node) visitAst(item, visitor);
    return;
  }
  const typed = node as TSESTree.Node;
  if (typeof typed.type !== 'string') return;
  visitor(typed);
  for (const key of Object.keys(typed)) {
    if (key === 'loc' || key === 'range' || key === 'parent') continue;
    visitAst((typed as unknown as Record<string, unknown>)[key], visitor);
  }
}

function getStringLiteralValue(node: TSESTree.Node | null | undefined): string | undefined {
  if (
    node &&
    node.type === AST_NODE_TYPES.Literal &&
    typeof node.value === 'string'
  ) {
    return node.value;
  }
  return undefined;
}

export function extractImports(
  ast: TSESTree.Program,
  filePath: string,
): ImportRecord[] {
  const imports: ImportRecord[] = [];
  const seenKey = new Set<string>();

  const pushImport = (rec: ImportRecord): void => {
    const key = `${rec.line}:${rec.source}:${rec.specifiers.map((s) => `${s.kind}:${s.localName}:${s.importedName}`).join(',')}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    imports.push(rec);
  };

  for (const stmt of ast.body) {
    if (stmt.type === AST_NODE_TYPES.ImportDeclaration) {
      const source = String(stmt.source.value);
      const specifiers: ImportSpecifier[] = [];
      for (const spec of stmt.specifiers) {
        if (spec.type === AST_NODE_TYPES.ImportDefaultSpecifier) {
          specifiers.push({
            localName: spec.local.name,
            importedName: 'default',
            kind: 'default',
          });
        } else if (spec.type === AST_NODE_TYPES.ImportNamespaceSpecifier) {
          specifiers.push({
            localName: spec.local.name,
            importedName: '*',
            kind: 'namespace',
          });
        } else if (spec.type === AST_NODE_TYPES.ImportSpecifier) {
          const importedName =
            spec.imported.type === AST_NODE_TYPES.Identifier
              ? spec.imported.name
              : String(spec.imported.value);
          specifiers.push({
            localName: spec.local.name,
            importedName,
            kind: 'named',
          });
        }
      }
      if (specifiers.length === 0) {
        specifiers.push({
          localName: '',
          importedName: '',
          kind: 'side-effect',
        });
      }
      pushImport({
        filePath,
        source,
        line: stmt.loc.start.line,
        isTypeOnly: stmt.importKind === 'type',
        specifiers,
      });
    } else if (
      stmt.type === AST_NODE_TYPES.ExportNamedDeclaration &&
      stmt.source
    ) {
      const specifiers: ImportSpecifier[] = stmt.specifiers.map((spec) => {
        const importedName =
          spec.local.type === AST_NODE_TYPES.Identifier
            ? spec.local.name
            : String(spec.local.value);
        const exportedName =
          spec.exported.type === AST_NODE_TYPES.Identifier
            ? spec.exported.name
            : String(spec.exported.value);
        return {
          localName: exportedName,
          importedName,
          kind: 'named',
        };
      });
      pushImport({
        filePath,
        source: String(stmt.source.value),
        line: stmt.loc.start.line,
        isTypeOnly: stmt.exportKind === 'type',
        specifiers,
      });
    } else if (stmt.type === AST_NODE_TYPES.ExportAllDeclaration) {
      pushImport({
        filePath,
        source: String(stmt.source.value),
        line: stmt.loc.start.line,
        isTypeOnly: stmt.exportKind === 'type',
        specifiers: [{ localName: '*', importedName: '*', kind: 'namespace' }],
      });
    }
  }

  // CommonJS require(...) and dynamic import(...)
  visitAst(ast, (node) => {
    if (node.type === AST_NODE_TYPES.VariableDeclarator && node.init) {
      if (
        node.init.type === AST_NODE_TYPES.CallExpression &&
        node.init.callee.type === AST_NODE_TYPES.Identifier &&
        node.init.callee.name === 'require' &&
        node.init.arguments.length === 1
      ) {
        const source = getStringLiteralValue(node.init.arguments[0]);
        if (!source) return;
        const specifiers: ImportSpecifier[] = [];
        if (node.id.type === AST_NODE_TYPES.Identifier) {
          specifiers.push({
            localName: node.id.name,
            importedName: 'default',
            kind: 'default',
          });
        } else if (node.id.type === AST_NODE_TYPES.ObjectPattern) {
          for (const prop of node.id.properties) {
            if (
              prop.type === AST_NODE_TYPES.Property &&
              prop.key.type === AST_NODE_TYPES.Identifier &&
              prop.value.type === AST_NODE_TYPES.Identifier
            ) {
              specifiers.push({
                localName: prop.value.name,
                importedName: prop.key.name,
                kind: 'named',
              });
            }
          }
        }
        pushImport({
          filePath,
          source,
          line: node.loc.start.line,
          isTypeOnly: false,
          specifiers,
        });
      }
      return;
    }

    if (
      node.type === AST_NODE_TYPES.CallExpression &&
      node.callee.type === AST_NODE_TYPES.Identifier &&
      node.callee.name === 'require' &&
      node.arguments.length === 1
    ) {
      const source = getStringLiteralValue(node.arguments[0]);
      if (!source) return;
      // Only add bare require if not already captured via VariableDeclarator on same line
      const alreadyCaptured = imports.some(
        (imp) => imp.line === node.loc.start.line && imp.source === source,
      );
      if (!alreadyCaptured) {
        pushImport({
          filePath,
          source,
          line: node.loc.start.line,
          isTypeOnly: false,
          specifiers: [{ localName: '', importedName: '', kind: 'side-effect' }],
        });
      }
      return;
    }

    if (node.type === AST_NODE_TYPES.ImportExpression) {
      const source = getStringLiteralValue(node.source);
      if (!source) return;
      pushImport({
        filePath,
        source,
        line: node.loc.start.line,
        isTypeOnly: false,
        specifiers: [{ localName: '*', importedName: '*', kind: 'namespace' }],
      });
    }
  });

  return imports;
}
