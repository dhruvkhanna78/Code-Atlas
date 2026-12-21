import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { createApp } from './app.js';
import { RepoStore } from './store/repoStore.js';
import { IngestService } from './ingestion/ingestService.js';

async function withServer(
  run: (baseUrl: string) => Promise<void>,
  deps?: { store?: RepoStore; ingestService?: IngestService },
): Promise<void> {
  const store = deps?.store ?? new RepoStore(60_000, 0);
  const app = createApp(
    {
      port: 0,
      corsOrigin: 'http://localhost:5173',
      repoTtlMs: 60_000,
      geminiApiKey: undefined,
    },
    { store, ingestService: deps?.ingestService },
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  try {
    const { port } = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${port}`);
  } finally {
    store.stopCleanup();
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

test('GET /api/health returns ok status', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);
    const body = (await response.json()) as {
      status: string;
      service: string;
      aiConfigured: boolean;
    };
    assert.equal(body.status, 'ok');
    assert.equal(body.service, 'code-atlas-backend');
    assert.equal(body.aiConfigured, false);
  });
});

test('POST/GET/DELETE /api/repos lifecycle works and rejects invalid URLs', async () => {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-api-'));
  const repoDir = path.join(tempDir, 'repo');
  await fs.mkdir(repoDir, { recursive: true });
  await fs.writeFile(path.join(repoDir, 'index.ts'), 'export const x = 1;\n');

  const store = new RepoStore(60_000, 0);
  const ingestService = new IngestService({
    store,
    cloneFn: async () => ({ tempDir, repoDir }),
  });

  await withServer(
    async (baseUrl) => {
      const bad = await fetch(`${baseUrl}/api/repos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'http://gitlab.com/a/b' }),
      });
      assert.equal(bad.status, 400);

      const created = await fetch(`${baseUrl}/api/repos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://github.com/octocat/demo' }),
      });
      assert.equal(created.status, 201);
      const { repo } = (await created.json()) as {
        repo: { id: string; owner: string; name: string; fileCount: number };
      };
      assert.equal(repo.owner, 'octocat');
      assert.equal(repo.name, 'demo');
      assert.equal(repo.fileCount, 1);

      const got = await fetch(`${baseUrl}/api/repos/${repo.id}`);
      assert.equal(got.status, 200);

      const deleted = await fetch(`${baseUrl}/api/repos/${repo.id}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.status, 204);

      const missing = await fetch(`${baseUrl}/api/repos/${repo.id}`);
      assert.equal(missing.status, 404);
    },
    { store, ingestService },
  );
});

test('unknown route returns 404 JSON error', async () => {
  await withServer(async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(response.status, 404);
    const body = (await response.json()) as { error: { code: string } };
    assert.equal(body.error.code, 'NOT_FOUND');
  });
});
