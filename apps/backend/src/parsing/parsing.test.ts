import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepoFile } from '@code-atlas/shared';
import { parseFile, parseRepositoryFiles } from './parseFile.js';
import { resolveImportPath } from './resolveImport.js';

function makeFile(filePath: string, content: string): RepoFile {
  const ext = (filePath.slice(filePath.lastIndexOf('.')) || '.ts') as RepoFile['extension'];
  return {
    path: filePath,
    extension: ext,
    sizeBytes: Buffer.byteLength(content, 'utf8'),
    lineCount: content.split('\n').length,
    content,
  };
}

test('resolveImportPath handles TS NodeNext .js->.ts mapping and index files', () => {
  const known = new Set([
    'src/index.ts',
    'src/utils/math.ts',
    'src/components/index.tsx',
  ]);

  assert.equal(
    resolveImportPath('src/index.ts', './utils/math.js', known),
    'src/utils/math.ts',
  );
  assert.equal(
    resolveImportPath('src/index.ts', './components', known),
    'src/components/index.tsx',
  );
  assert.equal(
    resolveImportPath('src/index.ts', 'express', known),
    undefined,
  );
});

test('parseFile extracts symbols, ES imports, calls, and exports', () => {
  const file = makeFile(
    'src/service.ts',
    [
      "import { helper } from './helper.js';",
      'export interface Config { debug: boolean; }',
      'export type Mode = "fast" | "safe";',
      'export class Runner {',
      '  run() {',
      '    return helper();',
      '  }',
      '}',
      'export const runAll = () => {',
      '  const r = new Runner();',
      '  return r.run();',
      '};',
    ].join('\n'),
  );

  const parsed = parseFile(file);
  assert.equal(parsed.parseError, undefined);
  assert.deepEqual(
    parsed.symbols.map((s) => `${s.kind}:${s.name}:${s.exported}`),
    [
      'interface:Config:true',
      'type:Mode:true',
      'class:Runner:true',
      'method:run:true',
      'function:runAll:true',
    ],
  );
  assert.equal(parsed.imports.length, 1);
  assert.equal(parsed.imports[0].source, './helper.js');
  assert.equal(parsed.calls.some((c) => c.calleeName === 'helper' && c.callerSymbolId === 'src/service.ts#Runner.run'), true);
  assert.equal(parsed.calls.some((c) => c.calleeName === 'Runner' && c.callerSymbolId === 'src/service.ts#runAll'), true);
  assert.equal(parsed.calls.some((c) => c.calleeName === 'run' && c.objectName === 'r'), true);
});

test('parseFile extracts CommonJS require and module.exports', () => {
  const file = makeFile(
    'index.js',
    [
      "const isNumber = require('is-number');",
      "const { helper } = require('./helper');",
      'function isOdd(value) {',
      '  return helper(isNumber(value));',
      '}',
      'module.exports = isOdd;',
    ].join('\n'),
  );

  const parsed = parseFile(file);
  assert.equal(parsed.parseError, undefined);
  assert.equal(parsed.imports.length, 2);
  assert.equal(parsed.symbols[0].name, 'isOdd');
  assert.equal(parsed.symbols[0].exported, true);
  assert.equal(parsed.exports.includes('default'), true);
});

test('parseRepositoryFiles resolves relative imports and isolates syntax errors', () => {
  const files = [
    makeFile('src/a.ts', "import { b } from './b.js';\nexport const a = () => b();\n"),
    makeFile('src/b.ts', 'export function b() { return 42; }\n'),
    makeFile('src/broken.ts', 'export function (( {\n'),
  ];

  const { parsedFiles, parseErrorCount } = parseRepositoryFiles(files);
  assert.equal(parseErrorCount, 1);
  const a = parsedFiles.find((f) => f.path === 'src/a.ts');
  assert.equal(a?.imports[0].resolvedPath, 'src/b.ts');
  const broken = parsedFiles.find((f) => f.path === 'src/broken.ts');
  assert.ok(broken?.parseError);
});
