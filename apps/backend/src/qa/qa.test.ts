import test from 'node:test';
import assert from 'node:assert/strict';
import type { RepoFile } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import { parseRepositoryFiles } from '../parsing/parseFile.js';
import type { StoredRepo } from '../store/repoStore.js';
import { chunkRepositoryFiles } from './chunker.js';
import { cosineSimilarity, l2Normalize } from './embeddings.js';
import { detectLanguage } from './language.js';
import { retrieveChunks } from './retrieval.js';
import { AskService, validateCitations } from './askService.js';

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

test('l2Normalize produces unit vector and handles zero vector', () => {
  const normalized = l2Normalize([3, 4]);
  assert.ok(Math.abs(normalized[0] - 0.6) < 1e-9);
  assert.ok(Math.abs(normalized[1] - 0.8) < 1e-9);
  assert.ok(Math.abs(cosineSimilarity(normalized, normalized) - 1) < 1e-9);

  assert.deepEqual(l2Normalize([0, 0, 0]), [0, 0, 0]);
});

test('detectLanguage supports English, Hindi, Hinglish, and explicit override', () => {
  assert.equal(detectLanguage('How does ingestRepository work?'), 'en');
  assert.equal(detectLanguage('यह फ़ंक्शन कैसे काम करता है?'), 'hi');
  assert.equal(detectLanguage('ye function kaise kaam karta hai batao'), 'hinglish');
  assert.equal(detectLanguage('How does it work?', 'hi'), 'hi');
});

test('chunkRepositoryFiles creates symbol-aligned chunks and covers imports', () => {
  const files = [
    makeFile(
      'src/auth.ts',
      [
        "import { verify } from './crypto.js';",
        '',
        'export function login(token: string) {',
        '  return verify(token);',
        '}',
        '',
        'export function logout() {',
        '  return true;',
        '}',
      ].join('\n'),
    ),
  ];
  const { parsedFiles } = parseRepositoryFiles(files);
  const chunks = chunkRepositoryFiles(files, parsedFiles);

  assert.equal(chunks.some((c) => c.symbolName === 'login' && c.startLine === 3 && c.endLine === 5), true);
  assert.equal(chunks.some((c) => c.symbolName === 'logout' && c.startLine === 7 && c.endLine === 9), true);
  assert.equal(chunks.some((c) => c.startLine === 1 && c.content.includes('import')), true);
});

test('retrieveChunks supports keyword-only fallback and hybrid ranking', () => {
  const chunks = [
    {
      id: 'a:1-3',
      filePath: 'src/math.ts',
      startLine: 1,
      endLine: 3,
      symbolName: 'addNumbers',
      content: 'export function addNumbers(a: number, b: number) { return a + b; }',
      embedding: l2Normalize([1, 0]),
    },
    {
      id: 'b:1-3',
      filePath: 'src/logger.ts',
      startLine: 1,
      endLine: 3,
      symbolName: 'logError',
      content: 'export function logError(msg: string) { console.error(msg); }',
      embedding: l2Normalize([0, 1]),
    },
  ];

  const kwOnly = retrieveChunks(chunks, 'where is addNumbers?', { topK: 1 });
  assert.equal(kwOnly[0].chunk.filePath, 'src/math.ts');

  const hybrid = retrieveChunks(chunks, 'logging errors', {
    queryEmbedding: l2Normalize([0, 1]),
    topK: 1,
  });
  assert.equal(hybrid[0].chunk.filePath, 'src/logger.ts');
});

test('validateCitations enforces retrieved chunk line boundaries', () => {
  const chunks = [
    {
      id: 'src/a.ts:3-6',
      filePath: 'src/a.ts',
      startLine: 3,
      endLine: 6,
      symbolName: 'foo',
      content: 'function foo() {\n  const x = 1;\n  return x;\n}',
    },
  ];

  const { valid, invalidCount } = validateCitations(
    [
      { filePath: 'src/a.ts', startLine: 4, endLine: 5 }, // valid
      { filePath: 'src/a.ts', startLine: 1, endLine: 5 }, // starts before chunk!
      { filePath: 'src/a.ts', startLine: 4, endLine: 9 }, // ends after chunk!
      { filePath: 'src/missing.ts', startLine: 1, endLine: 2 }, // unknown file
      { filePath: 'src/a.ts', startLine: 5, endLine: 4 }, // inverted range
    ],
    chunks,
  );

  assert.equal(valid.length, 1);
  assert.equal(invalidCount, 4);
  assert.equal(valid[0].symbolName, 'foo');
  assert.equal(valid[0].snippet, '  const x = 1;\n  return x;');
});

test('AskService returns 503 when Gemini is not configured and validates output when configured', async () => {
  const files = [makeFile('src/odd.ts', 'export function isOdd(n: number) {\n  return n % 2 !== 0;\n}\n')];
  const { parsedFiles } = parseRepositoryFiles(files);
  const record: StoredRepo = {
    id: 'r1',
    owner: 'o',
    name: 'n',
    url: 'https://github.com/o/n',
    files,
    totalBytes: 100,
    skippedCount: 0,
    warnings: [],
    parsedFiles,
    parseErrorCount: 0,
    createdAt: Date.now(),
    expiresAt: Date.now() + 60_000,
  };

  const disabled = new AskService({});
  await assert.rejects(
    () => disabled.ask(record, 'What does isOdd do?'),
    (err: unknown) => err instanceof AppError && err.code === 'AI_UNAVAILABLE' && err.statusCode === 503,
  );

  const enabled = new AskService({
    textGenerator: {
      model: 'mock-gemini',
      generate: async () =>
        JSON.stringify({
          answer: 'isOdd returns true when n is odd.',
          citations: [
            { filePath: 'src/odd.ts', startLine: 1, endLine: 3 },
            { filePath: 'src/odd.ts', startLine: 1, endLine: 99 },
          ],
        }),
    },
  });

  const resp = await enabled.ask(record, 'isOdd kya karta hai?');
  assert.equal(resp.language, 'hinglish');
  assert.equal(resp.citations.length, 1);
  assert.equal(resp.invalidCitationCount, 1);
  assert.equal(resp.model, 'mock-gemini');
});
