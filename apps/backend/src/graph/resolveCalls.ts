import type { CallRecord, ParsedFile, SymbolRecord } from '@code-atlas/shared';

export interface ResolvedCallEdge {
  sourceNodeId: string;
  targetSymbolId: string;
  line: number;
}

export function fileNodeId(filePath: string): string {
  return `file:${filePath}`;
}

function findExportedSymbol(
  targetFile: ParsedFile,
  importedName: string,
  fileMap: Map<string, ParsedFile>,
  visited: Set<string>,
): SymbolRecord | undefined {
  const visitKey = `${targetFile.path}:${importedName}`;
  if (visited.has(visitKey)) return undefined;
  visited.add(visitKey);

  if (importedName === 'default') {
    const exactDefault = targetFile.symbols.find(
      (s) => s.exported && s.name === 'default',
    );
    if (exactDefault) return exactDefault;
    // Prefer exported function/class for CommonJS `module.exports = fn`
    const firstExportedCallable = targetFile.symbols.find(
      (s) => s.exported && (s.kind === 'function' || s.kind === 'class'),
    );
    if (firstExportedCallable) return firstExportedCallable;
    return targetFile.symbols.find((s) => s.exported);
  }

  const direct = targetFile.symbols.find(
    (s) => s.name === importedName && s.exported && !s.parentSymbolId,
  );
  if (direct) return direct;

  // Follow re-exports (`export { foo } from './other'` or `export * from './other'`)
  for (const imp of targetFile.imports) {
    if (!imp.resolvedPath) continue;
    const nextFile = fileMap.get(imp.resolvedPath);
    if (!nextFile) continue;

    for (const spec of imp.specifiers) {
      if (spec.kind === 'named' && spec.localName === importedName) {
        const found = findExportedSymbol(nextFile, spec.importedName, fileMap, visited);
        if (found) return found;
      } else if (spec.kind === 'namespace' && spec.importedName === '*') {
        const found = findExportedSymbol(nextFile, importedName, fileMap, visited);
        if (found) return found;
      }
    }
  }

  return undefined;
}

function resolveSingleCall(
  call: CallRecord,
  sourceFile: ParsedFile,
  fileMap: Map<string, ParsedFile>,
): string | undefined {
  // 1. Method call on `this` inside a class
  if (call.objectName === 'this' && call.callerSymbolId) {
    const callerSym = sourceFile.symbols.find((s) => s.id === call.callerSymbolId);
    const parentClassId =
      callerSym?.kind === 'method' ? callerSym.parentSymbolId : callerSym?.id;
    if (parentClassId) {
      const siblingMethod = sourceFile.symbols.find(
        (s) => s.parentSymbolId === parentClassId && s.name === call.calleeName,
      );
      if (siblingMethod) return siblingMethod.id;
    }
  }

  // 2. Namespace import call: `ns.fn()`
  if (call.objectName && call.objectName !== 'this') {
    for (const imp of sourceFile.imports) {
      if (!imp.resolvedPath) continue;
      const nsSpec = imp.specifiers.find(
        (s) => s.kind === 'namespace' && s.localName === call.objectName,
      );
      if (!nsSpec) continue;
      const targetFile = fileMap.get(imp.resolvedPath);
      if (!targetFile) continue;
      const found = findExportedSymbol(targetFile, call.calleeName, fileMap, new Set());
      if (found) return found.id;
    }

    // Also handle local class/object method resolution if callee matches a unique method in file
    const localMethod = sourceFile.symbols.find(
      (s) => s.kind === 'method' && s.name === call.calleeName,
    );
    if (localMethod) return localMethod.id;
    return undefined;
  }

  // 3. Direct call to a symbol declared in the same file
  const localSymbol = sourceFile.symbols.find(
    (s) => s.name === call.calleeName && !s.parentSymbolId,
  );
  if (localSymbol) return localSymbol.id;

  // 4. Direct call to a named or default import from an internal file
  for (const imp of sourceFile.imports) {
    if (!imp.resolvedPath) continue;
    const spec = imp.specifiers.find(
      (s) =>
        (s.kind === 'named' || s.kind === 'default') &&
        s.localName === call.calleeName,
    );
    if (!spec) continue;
    const targetFile = fileMap.get(imp.resolvedPath);
    if (!targetFile) continue;
    const found = findExportedSymbol(targetFile, spec.importedName, fileMap, new Set());
    if (found) return found.id;
  }

  return undefined;
}

export function resolveCalls(parsedFiles: ParsedFile[]): ResolvedCallEdge[] {
  const fileMap = new Map(parsedFiles.map((f) => [f.path, f]));
  const edges: ResolvedCallEdge[] = [];
  const seen = new Set<string>();

  for (const file of parsedFiles) {
    if (file.parseError) continue;
    for (const call of file.calls) {
      const targetSymbolId = resolveSingleCall(call, file, fileMap);
      if (!targetSymbolId) continue;
      const sourceNodeId = call.callerSymbolId ?? fileNodeId(file.path);
      if (sourceNodeId === targetSymbolId) continue; // ignore direct recursion self-loop
      const key = `${sourceNodeId}->${targetSymbolId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        sourceNodeId,
        targetSymbolId,
        line: call.line,
      });
    }
  }

  return edges;
}
