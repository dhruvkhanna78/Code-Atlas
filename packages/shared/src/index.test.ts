import test from 'node:test';
import assert from 'node:assert/strict';
import { CODE_ATLAS_LIMITS } from './index.js';

test('CODE_ATLAS_LIMITS matches approved constraints', () => {
  assert.equal(CODE_ATLAS_LIMITS.MAX_FILES, 500);
  assert.equal(CODE_ATLAS_LIMITS.MAX_REPO_BYTES, 100 * 1024 * 1024);
  assert.equal(CODE_ATLAS_LIMITS.MAX_FILE_BYTES, 1 * 1024 * 1024);
  assert.equal(CODE_ATLAS_LIMITS.CLONE_TIMEOUT_MS, 30_000);
  assert.equal(CODE_ATLAS_LIMITS.DEFAULT_TTL_MS, 30 * 60 * 1000);
  assert.equal(CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS, 768);
  assert.deepEqual(CODE_ATLAS_LIMITS.SUPPORTED_EXTENSIONS, [
    '.js',
    '.jsx',
    '.ts',
    '.tsx',
  ]);
});
