import type { SupportedExtension } from './limits.js';

export type SymbolKind =
  | 'function'
  | 'class'
  | 'method'
  | 'interface'
  | 'type'
  | 'enum'
  | 'variable';

export interface SourceLocation {
  startLine: number;
  endLine: number;
}

export interface SymbolRecord {
  id: string;
  name: string;
  kind: SymbolKind;
  filePath: string;
  startLine: number;
  endLine: number;
  exported: boolean;
  parentSymbolId?: string;
}

export interface ImportSpecifier {
  localName: string;
  importedName: string;
  kind: 'named' | 'default' | 'namespace' | 'side-effect';
}

export interface ImportRecord {
  filePath: string;
  source: string;
  line: number;
  isTypeOnly: boolean;
  specifiers: ImportSpecifier[];
  resolvedPath?: string;
}

export interface CallRecord {
  filePath: string;
  callerSymbolId?: string;
  calleeName: string;
  objectName?: string;
  line: number;
}

export interface RepoFile {
  path: string;
  extension: SupportedExtension;
  sizeBytes: number;
  lineCount: number;
  content: string;
}

export interface ParsedFile {
  path: string;
  extension: SupportedExtension;
  symbols: SymbolRecord[];
  imports: ImportRecord[];
  calls: CallRecord[];
  exports: string[];
  parseError?: string;
}
