import { parse } from '@typescript-eslint/typescript-estree';
import type { ParsedFile, RepoFile } from '@code-atlas/shared';
import { extractSymbols } from './extractSymbols.js';
import { extractImports } from './extractImports.js';
import { extractCalls } from './extractCalls.js';
import { resolveImportPath } from './resolveImport.js';

export function parseFile(file: RepoFile): ParsedFile {
  try {
    const ast = parse(file.content, {
      loc: true,
      range: false,
      jsx: file.extension !== '.ts',
      filePath: file.path,
    });

    const { symbols, exports, nodeToSymbolId } = extractSymbols(ast, file.path);
    const imports = extractImports(ast, file.path);
    const calls = extractCalls(ast, file.path, nodeToSymbolId);

    return {
      path: file.path,
      extension: file.extension,
      symbols,
      imports,
      calls,
      exports,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      path: file.path,
      extension: file.extension,
      symbols: [],
      imports: [],
      calls: [],
      exports: [],
      parseError: message,
    };
  }
}

export function parseRepositoryFiles(files: RepoFile[]): {
  parsedFiles: ParsedFile[];
  parseErrorCount: number;
} {
  const knownFiles = new Set(files.map((f) => f.path));
  let parseErrorCount = 0;

  const parsedFiles = files.map((file) => {
    const parsed = parseFile(file);
    if (parsed.parseError) {
      parseErrorCount += 1;
      return parsed;
    }
    for (const imp of parsed.imports) {
      imp.resolvedPath = resolveImportPath(file.path, imp.source, knownFiles);
    }
    return parsed;
  });

  return { parsedFiles, parseErrorCount };
}
