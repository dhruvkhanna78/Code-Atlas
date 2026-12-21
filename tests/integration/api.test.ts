import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from '../../apps/backend/src/app.js';
import { RepoStore } from '../../apps/backend/src/store/repoStore.js';
import { IngestService } from '../../apps/backend/src/ingestion/ingestService.js';
import { parseRepositoryFiles } from '../../apps/backend/src/parsing/parseFile.js';
import { buildDependencyGraph } from '../../apps/backend/src/graph/buildGraph.js';
import { AskService } from '../../apps/backend/src/qa/askService.js';

const MINI_REPO_DIR = path.resolve(process.cwd(), 'tests/fixtures/mini-repo');

test('API integration flow works across health, ingest, graph, ask, impact, and delete', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-it-'));
  const repoDir = path.join(tempDir, 'repo');
  await fs.cp(MINI_REPO_DIR, repoDir, { recursive: true });

  const store = new RepoStore(60_000, 0);
  const askService = new AskService({
    textGenerator: {
      model: 'mock-gemini',
      generate: async () =>
        JSON.stringify({
          answer: 'isOdd delegates to isEven in src/legacy/isEven.js.',
          citations: [{ filePath: 'src/legacy/isOdd.js', startLine: 2, endLine: 4 }],
        }),
    },
  });

  const ingestService = new IngestService({
    store,
    cloneFn: async () => ({ tempDir, repoDir }),
    onIngested: async (record) => {
      const { parsedFiles, parseErrorCount } = parseRepositoryFiles(record.files);
      record.parsedFiles = parsedFiles;
      record.parseErrorCount = parseErrorCount;
      const { graph, graphData } = buildDependencyGraph(record.files, parsedFiles);
      record.graph = graph;
      record.graphData = graphData;
      await askService.indexRepository(record);
    },
  });

  const app = createApp(
    {
      port: 0,
      corsOrigin: 'http://localhost:5173',
      repoTtlMs: 60_000,
      geminiApiKey: 'test-key',
      geminiModel: 'mock-gemini',
    },
    { store, ingestService, askService },
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));

  try {
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);

    const ingestRes = await fetch(`${base}/api/repos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'https://github.com/local/mini-repo' }),
    });
    assert.equal(ingestRes.status, 201);
    const { repo } = (await ingestRes.json()) as {
      repo: { id: string; fileCount: number; parseErrorCount: number; status: string };
    };
    assert.equal(repo.fileCount, 35);
    assert.equal(repo.parseErrorCount, 0);
    assert.equal(repo.status, 'ready');

    const graphRes = await fetch(`${base}/api/repos/${repo.id}/graph`);
    assert.equal(graphRes.status, 200);
    const { graph } = (await graphRes.json()) as {
      graph: { summary: { fileCount: number; symbolCount: number } };
    };
    assert.equal(graph.summary.fileCount, 35);
    assert.ok(graph.summary.symbolCount >= 35);

    const askRes = await fetch(`${base}/api/repos/${repo.id}/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'isOdd kaise kaam karta hai?' }),
    });
    assert.equal(askRes.status, 200);
    const askBody = (await askRes.json()) as {
      language: string;
      citations: Array<{ filePath: string }>;
    };
    assert.equal(askBody.language, 'hinglish');
    assert.equal(askBody.citations.length, 1);

    const impactRes = await fetch(`${base}/api/repos/${repo.id}/impact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'symbol',
        target: 'src/utils/math.ts#add',
        includeSummary: false,
      }),
    });
    assert.equal(impactRes.status, 200);
    const impactBody = (await impactRes.json()) as { totalAffected: number };
    assert.ok(impactBody.totalAffected > 0);

    const delRes = await fetch(`${base}/api/repos/${repo.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 204);
  } finally {
    store.stopCleanup();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
});
