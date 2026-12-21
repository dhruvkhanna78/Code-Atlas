import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { walkRepositoryFiles } from '../../apps/backend/src/ingestion/walkFiles.js';
import { parseRepositoryFiles } from '../../apps/backend/src/parsing/parseFile.js';
import { buildDependencyGraph } from '../../apps/backend/src/graph/buildGraph.js';
import { chunkRepositoryFiles } from '../../apps/backend/src/qa/chunker.js';
import { retrieveChunks } from '../../apps/backend/src/qa/retrieval.js';
import { analyzeImpact } from '../../apps/backend/src/impact/analyzeImpact.js';
import type { StoredRepo } from '../../apps/backend/src/store/repoStore.js';

const MINI_REPO_DIR = path.resolve(process.cwd(), 'tests/fixtures/mini-repo');

test('full pipeline works end-to-end on mini-repo (30 .ts + 5 .js)', async () => {
  const walked = await walkRepositoryFiles(MINI_REPO_DIR);
  const tsFiles = walked.files.filter((f) => f.extension === '.ts');
  const jsFiles = walked.files.filter((f) => f.extension === '.js');

  assert.equal(tsFiles.length, 30);
  assert.equal(jsFiles.length, 5);
  assert.equal(walked.files.some((f) => f.path.startsWith('ignored/')), false);

  const { parsedFiles, parseErrorCount } = parseRepositoryFiles(walked.files);
  assert.equal(parseErrorCount, 0);

  const { graph, graphData } = buildDependencyGraph(walked.files, parsedFiles);
  assert.equal(graphData.summary.fileCount, 35);
  assert.ok(graphData.summary.symbolCount >= 35);
  assert.ok(graphData.summary.importEdgeCount >= 30);
  assert.ok(graphData.summary.callEdgeCount >= 20);

  // Verify barrel resolution: pricingService.quoteOrder -> core/pricing.calculateSubtotal
  assert.equal(
    graph.hasDirectedEdge(
      'src/services/pricingService.ts#quoteOrder',
      'src/core/pricing.ts#calculateSubtotal',
    ),
    true,
  );

  // Verify CommonJS chain: legacy/isOdd.js#isOdd -> legacy/isEven.js#isEven
  assert.equal(
    graph.hasDirectedEdge(
      'src/legacy/isOdd.js#isOdd',
      'src/legacy/isEven.js#isEven',
    ),
    true,
  );

  // Verify chunking and keyword retrieval
  const chunks = chunkRepositoryFiles(walked.files, parsedFiles);
  assert.ok(chunks.length >= 35);
  const top = retrieveChunks(chunks, 'calculateSubtotal pricing', { topK: 3 });
  assert.equal(top[0].chunk.filePath, 'src/core/pricing.ts');

  // Verify layered transitive impact + contains-edge asymmetry
  const repo: StoredRepo = {
    id: 'mini-repo',
    owner: 'local',
    name: 'mini-repo',
    url: 'https://github.com/local/mini-repo',
    files: walked.files,
    totalBytes: walked.totalBytes,
    skippedCount: walked.skippedCount,
    warnings: walked.warnings,
    parsedFiles,
    parseErrorCount,
    graph,
    graphData,
    chunks,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  };

  const formatImpact = await analyzeImpact(repo, {
    type: 'symbol',
    target: 'src/utils/format.ts#formatCurrency',
    includeSummary: false,
  });
  const affectedIds = new Set([
    ...formatImpact.direct.map((n) => n.id),
    ...formatImpact.transitive.map((n) => n.id),
  ]);
  // Direct caller quoteOrder and transitive caller createOrder must be affected
  assert.equal(affectedIds.has('src/services/pricingService.ts#quoteOrder'), true);
  assert.equal(affectedIds.has('src/services/orderService.ts#createOrder'), true);
  // Sibling symbol formatDate must NOT be pulled in!
  assert.equal(affectedIds.has('src/utils/format.ts#formatDate'), false);

  // CommonJS symbol impact via unified diff
  const diff = [
    'diff --git a/src/legacy/isEven.js b/src/legacy/isEven.js',
    '--- a/src/legacy/isEven.js',
    '+++ b/src/legacy/isEven.js',
    '@@ -1,3 +1,3 @@',
    ' function isEven(n) {',
    '-  return n % 2 === 0;',
    '+  return (n & 1) === 0;',
    ' }',
  ].join('\n');

  const diffImpact = await analyzeImpact(repo, {
    type: 'diff',
    target: diff,
    includeSummary: false,
  });
  assert.deepEqual(
    diffImpact.roots.map((r) => r.id),
    ['src/legacy/isEven.js#isEven'],
  );
  assert.equal(
    diffImpact.direct.some((n) => n.id === 'src/legacy/isOdd.js#isOdd'),
    true,
  );
  assert.equal(
    diffImpact.transitive.some((n) => n.id === 'src/legacy/legacyBridge.js#getLegacySummary'),
    true,
  );
});
