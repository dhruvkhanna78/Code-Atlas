import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepoFile } from '@code-atlas/shared';
import { parseRepositoryFiles } from '../parsing/parseFile.js';
import { buildDependencyGraph, filterGraphData } from './buildGraph.js';
import { fileNodeId } from './resolveCalls.js';
import { getDependencies, traverseReverseImpact } from './traversal.js';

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

test('buildDependencyGraph builds file, symbol, contains, imports, and calls edges', () => {
  const files = [
    makeFile(
      'src/math.ts',
      [
        'export function add(a: number, b: number) { return a + b; }',
        'export function unrelated() { return 0; }',
      ].join('\n'),
    ),
    makeFile(
      'src/barrel.ts',
      "export { add } from './math.js';\n",
    ),
    makeFile(
      'src/calc.ts',
      [
        "import { add } from './barrel.js';",
        'export function doubleSum(x: number) { return add(x, x); }',
      ].join('\n'),
    ),
    makeFile(
      'src/other.ts',
      [
        "import { unrelated } from './math.js';",
        'export function useUnrelated() { return unrelated(); }',
      ].join('\n'),
    ),
  ];

  const { parsedFiles } = parseRepositoryFiles(files);
  const { graph, graphData } = buildDependencyGraph(files, parsedFiles);

  assert.equal(graphData.summary.fileCount, 4);
  assert.equal(graphData.summary.symbolCount, 4);
  assert.equal(graphData.summary.importEdgeCount, 3);
  assert.equal(graphData.summary.containsEdgeCount, 4);
  // doubleSum -> add (resolved through barrel re-export!) and useUnrelated -> unrelated
  assert.equal(graph.hasDirectedEdge('src/calc.ts#doubleSum', 'src/math.ts#add'), true);
  assert.equal(graph.hasDirectedEdge('src/other.ts#useUnrelated', 'src/math.ts#unrelated'), true);

  const fileOnly = filterGraphData(graphData, { nodeType: 'file', edgeTypes: ['imports'] });
  assert.equal(fileOnly.nodes.length, 4);
  assert.equal(fileOnly.edges.length, 3);
});

test('traverseReverseImpact respects contains-edge asymmetry (no sibling explosion)', () => {
  const files = [
    makeFile(
      'src/lib.ts',
      [
        'export function targetFn() { return 1; }',
        'export function siblingFn() { return 2; }',
      ].join('\n'),
    ),
    makeFile(
      'src/consumerA.ts',
      "import { targetFn } from './lib.js';\nexport function callTarget() { return targetFn(); }\n",
    ),
    makeFile(
      'src/consumerB.ts',
      "import { siblingFn } from './lib.js';\nexport function callSibling() { return siblingFn(); }\n",
    ),
  ];

  const { parsedFiles } = parseRepositoryFiles(files);
  const { graph } = buildDependencyGraph(files, parsedFiles);

  const { impacted } = traverseReverseImpact(graph, ['src/lib.ts#targetFn']);
  const impactedIds = new Set(impacted.map((i) => i.nodeId));

  // Direct caller and containing file are impacted
  assert.equal(impactedIds.has('src/consumerA.ts#callTarget'), true);
  assert.equal(impactedIds.has(fileNodeId('src/lib.ts')), true);
  // Unrelated sibling symbol MUST NOT be dragged in via forward contains edge!
  assert.equal(impactedIds.has('src/lib.ts#siblingFn'), false);

  // Forward dependency check from callTarget
  const deps = getDependencies(graph, 'src/consumerA.ts#callTarget', ['calls']);
  assert.deepEqual(
    deps.map((d) => d.nodeId),
    ['src/lib.ts#targetFn'],
  );
});

test('traverseReverseImpact seeds explicit file root downward once', () => {
  const files = [
    makeFile('src/util.ts', 'export function helper() { return 1; }\n'),
    makeFile(
      'src/main.ts',
      "import { helper } from './util.js';\nexport function run() { return helper(); }\n",
    ),
  ];
  const { parsedFiles } = parseRepositoryFiles(files);
  const { graph } = buildDependencyGraph(files, parsedFiles);

  const { impacted } = traverseReverseImpact(graph, [fileNodeId('src/util.ts')]);
  const ids = new Set(impacted.map((i) => i.nodeId));
  assert.equal(ids.has('src/util.ts#helper'), true);
  assert.equal(ids.has('src/main.ts#run'), true);
  assert.equal(ids.has(fileNodeId('src/main.ts')), true);
});
