import type { AskLanguage, AskResponse, Citation } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import type { StoredRepo } from '../store/repoStore.js';
import { chunkRepositoryFiles, type CodeChunk } from './chunker.js';
import type { EmbeddingProvider } from './embeddings.js';
import type { TextGenerator } from './geminiClient.js';
import { detectLanguage } from './language.js';
import { buildQaPrompt } from './prompt.js';
import { retrieveChunks } from './retrieval.js';

interface RawLlmOutput {
  answer?: unknown;
  citations?: unknown;
}

interface RawCitation {
  filePath?: unknown;
  startLine?: unknown;
  endLine?: unknown;
  symbolName?: unknown;
}

export function validateCitations(
  rawCitations: unknown,
  retrievedChunks: CodeChunk[],
): { valid: Citation[]; invalidCount: number } {
  if (!Array.isArray(rawCitations)) {
    return { valid: [], invalidCount: 0 };
  }

  const valid: Citation[] = [];
  let invalidCount = 0;

  for (const item of rawCitations) {
    const c = item as RawCitation;
    if (
      typeof c?.filePath !== 'string' ||
      typeof c.startLine !== 'number' ||
      typeof c.endLine !== 'number' ||
      !Number.isInteger(c.startLine) ||
      !Number.isInteger(c.endLine) ||
      c.startLine < 1 ||
      c.endLine < c.startLine
    ) {
      invalidCount += 1;
      continue;
    }

    const filePath = c.filePath;
    const startLine = c.startLine;
    const endLine = c.endLine;

    const containing = retrievedChunks.find(
      (chunk) =>
        chunk.filePath === filePath &&
        startLine >= chunk.startLine &&
        endLine <= chunk.endLine,
    );

    if (!containing) {
      invalidCount += 1;
      continue;
    }

    const lines = containing.content.split('\n');
    const relStart = startLine - containing.startLine;
    const relEnd = endLine - containing.startLine;
    const snippet = lines.slice(relStart, relEnd + 1).join('\n');

    valid.push({
      filePath,
      startLine,
      endLine,
      symbolName:
        typeof c.symbolName === 'string'
          ? c.symbolName
          : containing.symbolName,
      snippet,
    });
  }

  return { valid, invalidCount };
}

function parseLlmJson(rawText: string): { answer: string; citations: unknown } {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  try {
    const parsed = JSON.parse(cleaned) as RawLlmOutput;
    if (typeof parsed.answer === 'string') {
      return { answer: parsed.answer, citations: parsed.citations };
    }
  } catch {
    // Fall back to returning plain text if model didn't emit strict JSON
  }
  return { answer: rawText, citations: [] };
}

export interface AskServiceOptions {
  embeddingProvider?: EmbeddingProvider;
  textGenerator?: TextGenerator;
}

export class AskService {
  private readonly embeddingProvider?: EmbeddingProvider;
  private readonly textGenerator?: TextGenerator;

  constructor(options: AskServiceOptions) {
    this.embeddingProvider = options.embeddingProvider;
    this.textGenerator = options.textGenerator;
  }

  public isConfigured(): boolean {
    return Boolean(this.textGenerator);
  }

  public async indexRepository(record: StoredRepo): Promise<void> {
    const chunks = chunkRepositoryFiles(record.files, record.parsedFiles);
    record.chunks = chunks;
    record.embeddingsReady = false;

    if (!this.embeddingProvider || chunks.length === 0) {
      return;
    }

    try {
      const vectors = await this.embeddingProvider.embedDocuments(
        chunks.map((c) => `${c.filePath}${c.symbolName ? ` (${c.symbolName})` : ''}\n${c.content}`),
      );
      for (let i = 0; i < chunks.length; i += 1) {
        chunks[i].embedding = vectors[i];
      }
      record.embeddingsReady = true;
    } catch (err) {
      // Never fail ingestion if Gemini embeddings fail; keyword retrieval stays active.
      console.warn(
        '[code-atlas-backend] Embedding generation failed; falling back to keyword retrieval:',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  public async ask(
    record: StoredRepo,
    question: unknown,
    requestedLanguage?: AskLanguage,
  ): Promise<AskResponse> {
    if (typeof question !== 'string' || question.trim().length === 0) {
      throw new AppError('BAD_REQUEST', 400, 'Question text is required.');
    }

    if (!this.textGenerator) {
      throw new AppError(
        'AI_UNAVAILABLE',
        503,
        'Gemini Q&A is not configured. Set GEMINI_API_KEY in .env to enable Q&A. Graph and impact analysis remain fully available.',
      );
    }

    if (!record.chunks) {
      record.chunks = chunkRepositoryFiles(record.files, record.parsedFiles);
    }

    const trimmedQuestion = question.trim();
    const language = detectLanguage(trimmedQuestion, requestedLanguage);

    let queryEmbedding: number[] | undefined;
    if (this.embeddingProvider && record.embeddingsReady) {
      try {
        queryEmbedding = await this.embeddingProvider.embedQuery(trimmedQuestion);
      } catch (err) {
        console.warn(
          '[code-atlas-backend] Query embedding failed; using keyword retrieval:',
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    const retrieved = retrieveChunks(record.chunks, trimmedQuestion, {
      queryEmbedding,
      topK: 8,
    });

    const { systemInstruction, userPrompt } = buildQaPrompt(
      `${record.owner}/${record.name}`,
      trimmedQuestion,
      language,
      retrieved,
    );

    let rawAnswer: string;
    try {
      rawAnswer = await this.textGenerator.generate({
        systemInstruction,
        userPrompt,
        jsonMode: true,
      });
    } catch (err) {
      throw new AppError(
        'AI_UNAVAILABLE',
        503,
        `Gemini Q&A request failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }

    const parsed = parseLlmJson(rawAnswer);
    const { valid, invalidCount } = validateCitations(
      parsed.citations,
      retrieved.map((r) => r.chunk),
    );

    return {
      answer: parsed.answer,
      language,
      citations: valid,
      invalidCitationCount: invalidCount,
      retrievedChunkCount: retrieved.length,
      model: this.textGenerator.model,
    };
  }
}
