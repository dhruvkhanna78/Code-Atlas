import { AST_NODE_TYPES, type TSESTree } from '@typescript-eslint/typescript-estree';
import type { SymbolKind, SymbolRecord } from '@code-atlas/shared';

export interface ExtractSymbolsResult {
  symbols: SymbolRecord[];
  exports: string[];
  /** Map from AST node to its extracted symbol ID for call attribution. */
  nodeToSymbolId: WeakMap<object, string>;
}

function makeId(filePath: string, name: string, usedIds: Set<string>, startLine: number): string {
  const base = `${filePath}#${name}`;
  if (!usedIds.has(base)) {
    usedIds.add(base);
    return base;
  }
  const disambiguated = `${base}@${startLine}`;
  usedIds.add(disambiguated);
  return disambiguated;
}

function getLineRange(node: TSESTree.Node): { startLine: number; endLine: number } {
  return {
    startLine: node.loc.start.line,
    endLine: node.loc.end.line,
  };
}

function isFunctionLikeInit(init: TSESTree.Expression | null | undefined): boolean {
  if (!init) return false;
  return (
    init.type === AST_NODE_TYPES.ArrowFunctionExpression ||
    init.type === AST_NODE_TYPES.FunctionExpression
  );
}

function isRequireInit(init: TSESTree.Expression | null | undefined): boolean {
  return (
    !!init &&
    init.type === AST_NODE_TYPES.CallExpression &&
    init.callee.type === AST_NODE_TYPES.Identifier &&
    init.callee.name === 'require'
  );
}

function extractDeclaration(
  decl: TSESTree.Node,
  filePath: string,
  exported: boolean,
  symbols: SymbolRecord[],
  exportsSet: Set<string>,
  usedIds: Set<string>,
  nodeToSymbolId: WeakMap<object, string>,
): void {
  const { startLine, endLine } = getLineRange(decl);

  switch (decl.type) {
    case AST_NODE_TYPES.FunctionDeclaration: {
      const fn = decl as TSESTree.FunctionDeclaration;
      const name = fn.id?.name ?? (exported ? 'default' : undefined);
      if (!name) return;
      const id = makeId(filePath, name, usedIds, startLine);
      symbols.push({ id, name, kind: 'function', filePath, startLine, endLine, exported });
      nodeToSymbolId.set(fn, id);
      if (exported) exportsSet.add(name);
      break;
    }

    case AST_NODE_TYPES.ClassDeclaration: {
      const cls = decl as TSESTree.ClassDeclaration;
      const name = cls.id?.name ?? (exported ? 'default' : undefined);
      if (!name) return;
      const classId = makeId(filePath, name, usedIds, startLine);
      symbols.push({ id: classId, name, kind: 'class', filePath, startLine, endLine, exported });
      nodeToSymbolId.set(cls, classId);
      if (exported) exportsSet.add(name);

      for (const member of cls.body.body) {
        if (
          member.type === AST_NODE_TYPES.MethodDefinition &&
          member.key.type === AST_NODE_TYPES.Identifier
        ) {
          const methodName = member.key.name;
          const mRange = getLineRange(member);
          const methodId = makeId(filePath, `${name}.${methodName}`, usedIds, mRange.startLine);
          symbols.push({
            id: methodId,
            name: methodName,
            kind: 'method',
            filePath,
            startLine: mRange.startLine,
            endLine: mRange.endLine,
            exported,
            parentSymbolId: classId,
          });
          nodeToSymbolId.set(member, methodId);
          nodeToSymbolId.set(member.value, methodId);
        }
      }
      break;
    }

    case AST_NODE_TYPES.TSInterfaceDeclaration: {
      const iface = decl as TSESTree.TSInterfaceDeclaration;
      const name = iface.id.name;
      const id = makeId(filePath, name, usedIds, startLine);
      symbols.push({ id, name, kind: 'interface', filePath, startLine, endLine, exported });
      if (exported) exportsSet.add(name);
      break;
    }

    case AST_NODE_TYPES.TSTypeAliasDeclaration: {
      const alias = decl as TSESTree.TSTypeAliasDeclaration;
      const name = alias.id.name;
      const id = makeId(filePath, name, usedIds, startLine);
      symbols.push({ id, name, kind: 'type', filePath, startLine, endLine, exported });
      if (exported) exportsSet.add(name);
      break;
    }

    case AST_NODE_TYPES.TSEnumDeclaration: {
      const en = decl as TSESTree.TSEnumDeclaration;
      const name = en.id.name;
      const id = makeId(filePath, name, usedIds, startLine);
      symbols.push({ id, name, kind: 'enum', filePath, startLine, endLine, exported });
      if (exported) exportsSet.add(name);
      break;
    }

    case AST_NODE_TYPES.VariableDeclaration: {
      const varDecl = decl as TSESTree.VariableDeclaration;
      for (const declarator of varDecl.declarations) {
        if (declarator.id.type !== AST_NODE_TYPES.Identifier) continue;
        if (isRequireInit(declarator.init)) continue;
        const name = declarator.id.name;
        const kind: SymbolKind = isFunctionLikeInit(declarator.init)
          ? 'function'
          : 'variable';
        const dRange = getLineRange(declarator);
        const id = makeId(filePath, name, usedIds, dRange.startLine);
        symbols.push({
          id,
          name,
          kind,
          filePath,
          startLine: dRange.startLine,
          endLine: dRange.endLine,
          exported,
        });
        if (declarator.init) {
          nodeToSymbolId.set(declarator.init, id);
        }
        nodeToSymbolId.set(declarator, id);
        if (exported) exportsSet.add(name);
      }
      break;
    }

    default:
      break;
  }
}

function handleCommonJsExport(
  stmt: TSESTree.ExpressionStatement,
  filePath: string,
  exportsSet: Set<string>,
  symbols: SymbolRecord[],
  nodeToSymbolId: WeakMap<object, string>,
): void {
  if (stmt.expression.type !== AST_NODE_TYPES.AssignmentExpression) return;
  const { left, right } = stmt.expression;
  if (left.type !== AST_NODE_TYPES.MemberExpression) return;

  // module.exports = ...
  if (
    left.object.type === AST_NODE_TYPES.Identifier &&
    left.object.name === 'module' &&
    left.property.type === AST_NODE_TYPES.Identifier &&
    left.property.name === 'exports'
  ) {
    exportsSet.add('default');
    if (right.type === AST_NODE_TYPES.Identifier) {
      const rightName = right.name;
      const sym = symbols.find((s) => s.name === rightName);
      if (sym) sym.exported = true;
    } else if (
      right.type === AST_NODE_TYPES.FunctionExpression ||
      right.type === AST_NODE_TYPES.ArrowFunctionExpression
    ) {
      const name =
        right.type === AST_NODE_TYPES.FunctionExpression && right.id?.name
          ? right.id.name
          : 'default';
      const { startLine, endLine } = getLineRange(right);
      const id = `${filePath}#${name}`;
      if (!symbols.some((s) => s.id === id)) {
        symbols.push({
          id,
          name,
          kind: 'function',
          filePath,
          startLine,
          endLine,
          exported: true,
        });
        nodeToSymbolId.set(right, id);
      }
      if (name !== 'default') exportsSet.add(name);
    } else if (right.type === AST_NODE_TYPES.ObjectExpression) {
      for (const prop of right.properties) {
        if (
          prop.type === AST_NODE_TYPES.Property &&
          prop.key.type === AST_NODE_TYPES.Identifier
        ) {
          const propName = prop.key.name;
          exportsSet.add(propName);
          const sym = symbols.find((s) => s.name === propName);
          if (sym) sym.exported = true;
        }
      }
    }
    return;
  }

  // exports.foo = ...
  if (
    left.object.type === AST_NODE_TYPES.Identifier &&
    left.object.name === 'exports' &&
    left.property.type === AST_NODE_TYPES.Identifier
  ) {
    const exportedName = left.property.name;
    exportsSet.add(exportedName);
    const sym = symbols.find((s) => s.name === exportedName);
    if (sym) sym.exported = true;
  }
}

export function extractSymbols(
  ast: TSESTree.Program,
  filePath: string,
): ExtractSymbolsResult {
  const symbols: SymbolRecord[] = [];
  const exportsSet = new Set<string>();
  const usedIds = new Set<string>();
  const nodeToSymbolId = new WeakMap<object, string>();
  const exportedLocalNames = new Set<string>();

  for (const stmt of ast.body) {
    if (stmt.type === AST_NODE_TYPES.ExportNamedDeclaration) {
      if (stmt.declaration) {
        extractDeclaration(
          stmt.declaration,
          filePath,
          true,
          symbols,
          exportsSet,
          usedIds,
          nodeToSymbolId,
        );
      }
      for (const spec of stmt.specifiers) {
        if (spec.type === AST_NODE_TYPES.ExportSpecifier) {
          const exportedName =
            spec.exported.type === AST_NODE_TYPES.Identifier
              ? spec.exported.name
              : String(spec.exported.value);
          exportsSet.add(exportedName);
          if (
            !stmt.source &&
            spec.local.type === AST_NODE_TYPES.Identifier
          ) {
            exportedLocalNames.add(spec.local.name);
          }
        }
      }
      continue;
    }

    if (stmt.type === AST_NODE_TYPES.ExportDefaultDeclaration) {
      const decl = stmt.declaration;
      if (
        decl.type === AST_NODE_TYPES.FunctionDeclaration ||
        decl.type === AST_NODE_TYPES.ClassDeclaration ||
        decl.type === AST_NODE_TYPES.TSInterfaceDeclaration
      ) {
        extractDeclaration(
          decl,
          filePath,
          true,
          symbols,
          exportsSet,
          usedIds,
          nodeToSymbolId,
        );
      } else if (decl.type === AST_NODE_TYPES.Identifier) {
        exportsSet.add('default');
        exportedLocalNames.add(decl.name);
      } else {
        exportsSet.add('default');
      }
      continue;
    }

    if (stmt.type === AST_NODE_TYPES.ExpressionStatement) {
      handleCommonJsExport(stmt, filePath, exportsSet, symbols, nodeToSymbolId);
      continue;
    }

    extractDeclaration(
      stmt,
      filePath,
      false,
      symbols,
      exportsSet,
      usedIds,
      nodeToSymbolId,
    );
  }

  for (const sym of symbols) {
    if (exportedLocalNames.has(sym.name)) {
      sym.exported = true;
    }
  }

  return {
    symbols,
    exports: Array.from(exportsSet),
    nodeToSymbolId,
  };
}
