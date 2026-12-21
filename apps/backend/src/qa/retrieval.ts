import type { CodeChunk } from './chunker.js';
import { cosineSimilarity } from './embeddings.js';

export interface RetrievedChunk {
  chunk: CodeChunk;
  score: number;
  vectorScore: number;
  keywordScore: number;
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'is', 'are', 'was', 'were', 'in', 'on', 'at', 'to', 'for',
  'of', 'and', 'or', 'how', 'what', 'where', 'which', 'who', 'why', 'does', 'do',
  'this', 'that', 'it', 'with', 'from', 'by', 'as', 'be', 'can', 'me',
  // Common Hindi/Hinglish glue words
  'hai', 'hain', 'kya', 'ka', 'ki', 'ke', 'ko', 'se', 'mein', 'aur', 'ya',
  'yeh', 'woh', 'kaise', 'batao', 'samjhao', 'karo', 'karta', 'karti',
]);

export function tokenize(text: string): string[] {
  // Split camelCase boundaries before lowercasing
  const expanded = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return expanded
    .toLowerCase()
    .split(/[^a-z0-9_\u0900-\u097f]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

function computeKeywordScore(queryTokens: string[], chunk: CodeChunk): number {
  if (queryTokens.length === 0) return 0;
  const pathLower = chunk.filePath.toLowerCase();
  const symbolLower = (chunk.symbolName ?? '').toLowerCase();
  const contentLower = chunk.content.toLowerCase();

  let score = 0;
  for (const token of queryTokens) {
    if (symbolLower.includes(token)) {
      score += 3.0;
    }
    if (pathLower.includes(token)) {
      score += 1.5;
    }
    // Count occurrences with diminishing returns
    let count = 0;
    let idx = contentLower.indexOf(token);
    while (idx !== -1 && count < 10) {
      count += 1;
      idx = contentLower.indexOf(token, idx + token.length);
    }
    if (count > 0) {
      score += 1 + Math.log(count);
    }
  }
  return score;
}

/**
 * In-memory hybrid vector + keyword retrieval.
 * Falls back cleanly to keyword-only ranking if embeddings are unavailable.
 */
export function retrieveChunks(
  chunks: CodeChunk[],
  query: string,
  options: {
    queryEmbedding?: number[];
    topK?: number;
  } = {},
): RetrievedChunk[] {
  if (chunks.length === 0) return [];
  const topK = options.topK ?? 8;
  const queryTokens = tokenize(query);
  const useVectors =
    Array.isArray(options.queryEmbedding) &&
    options.queryEmbedding.length > 0 &&
    chunks.some((c) => Array.isArray(c.embedding) && c.embedding.length > 0);

  const raw = chunks.map((chunk) => {
    const keywordScore = computeKeywordScore(queryTokens, chunk);
    const vectorScore =
      useVectors && chunk.embedding && options.queryEmbedding
        ? Math.max(0, cosineSimilarity(options.queryEmbedding, chunk.embedding))
        : 0;
    return { chunk, keywordScore, vectorScore };
  });

  const maxKeyword = raw.reduce((m, r) => Math.max(m, r.keywordScore), 0);
  const maxVector = raw.reduce((m, r) => Math.max(m, r.vectorScore), 0);

  const scored: RetrievedChunk[] = raw.map((item) => {
    const normKeyword = maxKeyword > 0 ? item.keywordScore / maxKeyword : 0;
    const normVector = maxVector > 0 ? item.vectorScore / maxVector : 0;
    const score = useVectors
      ? 0.65 * normVector + 0.35 * normKeyword
      : normKeyword;
    return {
      chunk: item.chunk,
      score,
      vectorScore: item.vectorScore,
      keywordScore: item.keywordScore,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}
