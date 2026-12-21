import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepoFile } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { parseRepositoryFiles } from '../parsing/parseFile.js';
import { buildDependencyGraph } from '../graph/buildGraph.js';
import type { StoredRepo } from '../store/repoStore.js';
import { analyzeImpact } from './analyzeImpact.js';

function makeRepo(): StoredRepo {
  const files: RepoFile[] = [
    {
      path: 'src/math.ts',
      extension: '.ts',
      sizeBytes: 200,
      lineCount: 7,
      content: [
        'export function add(a: number, b: number) {',
        '  return a + b;',
        '}',
        '',
        'export function sub(a: number, b: number) {',
        '  return a - b;',
        '}',
      ].join('\n'),
    },
    {
      path: 'src/calc.ts',
      extension: '.ts',
      sizeBytes: 150,
      lineCount: 4,
      content: [
        "import { add } from './math.js';",
        'export function double(x: number) {',
        '  return add(x, x);',
        '}',
      ].join('\n'),
    },
    {
      path: 'src/app.ts',
      extension: '.ts',
      sizeBytes: 150,
      lineCount: 4,
      content: [
        "import { double } from './calc.js';",
        'export function run() {',
        '  return double(2);',
        '}',
      ].join('\n'),
    },
  ];

  const { parsedFiles, parseErrorCount } = parseRepositoryFiles(files);
  const { graph, graphData } = buildDependencyGraph(files, parsedFiles);
  return {
    id: 'r1',
    owner: 'o',
    name: 'n',
    url: 'https://github.com/o/n',
    files,
    totalBytes: 500,
    skippedCount: 0,
    warnings: [],
    parsedFiles,
    parseErrorCount,
    graph,
    graphData,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  };
}

test('analyzeImpact handles symbol, file, and unified diff targets', async () => {
  const repo = makeRepo();

  const bySymbol = await analyzeImpact(repo, { type: 'symbol', target: 'add' });
  assert.deepEqual(
    bySymbol.roots.map((r) => r.id),
    ['src/math.ts#add'],
  );
  assert.equal(bySymbol.direct.some((n) => n.id === 'src/calc.ts#double'), true);
  assert.equal(bySymbol.transitive.some((n) => n.id === 'src/app.ts#run'), true);
  // Sibling `sub` must not be impacted
  assert.equal(bySymbol.direct.some((n) => n.id === 'src/math.ts#sub'), false);
  assert.equal(bySymbol.transitive.some((n) => n.id === 'src/math.ts#sub'), false);

  const byFile = await analyzeImpact(repo, { type: 'file', target: 'src/math.ts' });
  assert.equal(byFile.direct.some((n) => n.id === 'src/math.ts#add'), true);
  assert.equal(byFile.direct.some((n) => n.id === 'src/math.ts#sub'), true);

  const diff = [
    'diff --git a/src/math.ts b/src/math.ts',
    '--- a/src/math.ts',
    '+++ b/src/math.ts',
    '@@ -1,3 +1,3 @@',
    ' export function add(a: number, b: number) {',
    '-  return a + b;',
    '+  return a + b + 0;',
    ' }',
  ].join('\n');

  const byDiff = await analyzeImpact(repo, { type: 'diff', target: diff });
  assert.deepEqual(
    byDiff.roots.map((r) => r.id),
    ['src/math.ts#add'],
  );
  assert.equal(byDiff.transitive.some((n) => n.id === 'src/app.ts#run'), true);
});

test('analyzeImpact preserves structured result when Gemini summary fails', async () => {
  const repo = makeRepo();
  const result = await analyzeImpact(repo, {
    type: 'symbol',
    target: 'add',
    textGenerator: {
      model: 'failing-mock',
      generate: async () => {
        throw new Error('Quota exceeded');
      },
    },
  });

  assert.equal(result.summaryAvailable, false);
  assert.equal(result.summaryError, 'Quota exceeded');
  assert.equal(result.totalAffected > 0, true);
});

test('analyzeImpact rejects invalid diff text and unknown targets', async () => {
  const repo = makeRepo();
  await assert.rejects(
    () => analyzeImpact(repo, { type: 'diff', target: 'not a diff' }),
    (err: unknown) => err instanceof AppError && err.code === 'INVALID_DIFF',
  );
  await assert.rejects(
    () => analyzeImpact(repo, { type: 'symbol', target: 'doesNotExist' }),
    (err: unknown) => err instanceof AppError && err.code === 'TARGET_NOT_FOUND',
  );
});
