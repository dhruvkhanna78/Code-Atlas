import { GoogleGenAI } from '@google/genai';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';

export const EMBEDDING_MODEL = 'gemini-embedding-001';
const BATCH_SIZE = 32;

/**
 * Manually L2-normalizes an embedding vector so cosine similarity equals dot product.
 */
export function l2Normalize(vector: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vector.length; i += 1) {
    sumSq += vector[i] * vector[i];
  }
  const norm = Math.sqrt(sumSq);
  if (!Number.isFinite(norm) || norm === 0) {
    return vector.slice();
  }
  return vector.map((v) => v / norm);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  for (let i = 0; i < len; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

export interface EmbeddingProvider {
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  private readonly ai: GoogleGenAI;

  constructor(apiKey: string) {
    this.ai = new GoogleGenAI({ apiKey });
  }

  public async embedDocuments(texts: string[]): Promise<number[][]> {
    const results: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE);
      const response = await this.ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: batch,
        config: {
          outputDimensionality: CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS,
          taskType: 'RETRIEVAL_DOCUMENT',
        },
      });

      const embeddings = response.embeddings ?? [];
      if (embeddings.length !== batch.length) {
        throw new Error(
          `Expected ${batch.length} embeddings from ${EMBEDDING_MODEL}, received ${embeddings.length}.`,
        );
      }

      for (const emb of embeddings) {
        if (!emb.values || emb.values.length !== CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS) {
          throw new Error(
            `Expected ${CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS}-dim embedding from ${EMBEDDING_MODEL}.`,
          );
        }
        results.push(l2Normalize(emb.values));
      }
    }

    return results;
  }

  public async embedQuery(text: string): Promise<number[]> {
    const response = await this.ai.models.embedContent({
      model: EMBEDDING_MODEL,
      contents: text,
      config: {
        outputDimensionality: CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS,
        taskType: 'RETRIEVAL_QUERY',
      },
    });

    const values = response.embeddings?.[0]?.values;
    if (!values || values.length !== CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS) {
      throw new Error(
        `Expected ${CODE_ATLAS_LIMITS.EMBEDDING_DIMENSIONS}-dim query embedding from ${EMBEDDING_MODEL}.`,
      );
    }
    return l2Normalize(values);
  }
}
