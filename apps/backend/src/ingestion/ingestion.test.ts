import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { RepoStore } from '../store/repoStore.js';
import { validateGitHubUrl } from './validateUrl.js';
import { walkRepositoryFiles } from './walkFiles.js';
import { IngestService } from './ingestService.js';

test('validateGitHubUrl accepts valid public GitHub HTTPS URLs', () => {
  const a = validateGitHubUrl('https://github.com/jonschlinkert/is-odd');
  assert.deepEqual(a, {
    owner: 'jonschlinkert',
    repo: 'is-odd',
    cloneUrl: 'https://github.com/jonschlinkert/is-odd.git',
    displayUrl: 'https://github.com/jonschlinkert/is-odd',
  });

  const b = validateGitHubUrl('https://github.com/owner/my-repo.git/');
  assert.equal(b.repo, 'my-repo');
  assert.equal(b.cloneUrl, 'https://github.com/owner/my-repo.git');
});

test('validateGitHubUrl rejects non-HTTPS, non-GitHub, credentials, query, and deep paths', () => {
  const badUrls = [
    '',
    'http://github.com/owner/repo',
    'ssh://git@github.com/owner/repo.git',
    'file:///etc/passwd',
    'https://user:pass@github.com/owner/repo',
    'https://gitlab.com/owner/repo',
    'https://github.com.evil.com/owner/repo',
    'https://github.com/owner/repo/tree/main',
    'https://github.com/owner/repo?tab=readme',
    'https://github.com/owner/repo#readme',
    'https://github.com/owner',
    'https://github.com/../repo',
  ];

  for (const url of badUrls) {
    assert.throws(
      () => validateGitHubUrl(url),
      (err: unknown) => err instanceof AppError && err.code === 'INVALID_URL' && err.statusCode === 400,
      `Expected INVALID_URL for ${url}`,
    );
  }
});

test('walkRepositoryFiles filters extensions, respects .gitignore, and normalizes POSIX paths', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-walk-'));
  try {
    await fs.writeFile(path.join(dir, '.gitignore'), 'ignored-dir/\n*.gen.ts\n');
    await fs.mkdir(path.join(dir, 'src'), { recursive: true });
    await fs.mkdir(path.join(dir, 'ignored-dir'), { recursive: true });
    await fs.mkdir(path.join(dir, 'node_modules/pkg'), { recursive: true });
    await fs.mkdir(path.join(dir, 'src/sub'), { recursive: true });

    await fs.writeFile(path.join(dir, 'src/.gitignore'), 'secret.js\n');
    await fs.writeFile(path.join(dir, 'src/index.ts'), 'export const a = 1;\nexport const b = 2;\n');
    await fs.writeFile(path.join(dir, 'src/app.tsx'), 'export const App = () => null;\n');
    await fs.writeFile(path.join(dir, 'src/util.js'), 'module.exports = {};\n');
    await fs.writeFile(path.join(dir, 'src/comp.jsx'), 'export const C = () => null;\n');
    await fs.writeFile(path.join(dir, 'src/secret.js'), 'export const s = 0;\n');
    await fs.writeFile(path.join(dir, 'src/sub/foo.gen.ts'), 'export const g = 1;\n');
    await fs.writeFile(path.join(dir, 'ignored-dir/skip.ts'), 'export const x = 1;\n');
    await fs.writeFile(path.join(dir, 'node_modules/pkg/index.js'), 'module.exports = 1;\n');
    await fs.writeFile(path.join(dir, 'README.md'), '# hello\n');

    const result = await walkRepositoryFiles(dir);
    assert.deepEqual(
      result.files.map((f) => f.path),
      ['src/app.tsx', 'src/comp.jsx', 'src/index.ts', 'src/util.js'],
    );
    const indexFile = result.files.find((f) => f.path === 'src/index.ts');
    assert.equal(indexFile?.lineCount, 3);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('walkRepositoryFiles rejects oversized files and empty repos', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-limit-'));
  try {
    await fs.writeFile(path.join(dir, 'README.md'), 'docs only');
    await assert.rejects(
      () => walkRepositoryFiles(dir),
      (err: unknown) => err instanceof AppError && err.code === 'NO_SUPPORTED_FILES',
    );

    const bigBuffer = Buffer.alloc(CODE_ATLAS_LIMITS.MAX_FILE_BYTES + 10, 'a');
    await fs.writeFile(path.join(dir, 'huge.ts'), bigBuffer);
    await assert.rejects(
      () => walkRepositoryFiles(dir),
      (err: unknown) => err instanceof AppError && err.code === 'FILE_TOO_LARGE' && err.statusCode === 413,
    );
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('RepoStore expires entries after TTL', () => {
  const store = new RepoStore(1000, 0);
  const now = Date.now();
  store.set({
    id: 'r1',
    owner: 'o',
    name: 'n',
    url: 'https://github.com/o/n',
    files: [],
    totalBytes: 0,
    skippedCount: 0,
    warnings: [],
    parsedFiles: [],
    parseErrorCount: 0,
    createdAt: now - 2000,
    expiresAt: now - 1000,
  });

  assert.equal(store.get('r1'), undefined);
  assert.equal(store.list().length, 0);
});

test('IngestService rejects concurrent ingestion with 429 and cleans up temp dir', async () => {
  const store = new RepoStore(60_000, 0);
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-ing-'));
  const repoDir = path.join(tempDir, 'repo');
  await fs.mkdir(repoDir, { recursive: true });
  await fs.writeFile(path.join(repoDir, 'index.js'), 'export const ok = true;\n');

  let releaseClone!: () => void;
  const cloneGate = new Promise<void>((resolve) => {
    releaseClone = resolve;
  });

  const service = new IngestService({
    store,
    cloneFn: async () => {
      await cloneGate;
      return { tempDir, repoDir };
    },
  });

  const firstPromise = service.ingestFromUrl('https://github.com/octocat/hello-world');

  // Allow first call to enter cloneFn
  await Promise.resolve();

  await assert.rejects(
    () => service.ingestFromUrl('https://github.com/octocat/other'),
    (err: unknown) =>
      err instanceof AppError &&
      err.code === 'INGESTION_IN_PROGRESS' &&
      err.statusCode === 429,
  );

  releaseClone();
  const summary = await firstPromise;
  assert.equal(summary.owner, 'octocat');
  assert.equal(summary.name, 'hello-world');
  assert.equal(summary.fileCount, 1);
  assert.equal(service.isIngestionInFlight(), false);

  // Confirm temp directory was removed
  await assert.rejects(() => fs.access(tempDir));
});
