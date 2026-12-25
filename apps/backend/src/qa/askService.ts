import type {
  AskHistoryItem,
  AskLanguage,
  AskResponse,
  Citation,
} from '@code-atlas/shared';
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

function isBroadOverviewQuestion(q: string): boolean {
  return (
    /\b(overview|architecture|folder structure|project structure|summary|summari[sz]e)\b/i.test(q) ||
    // "explain this repo", "what does the project do", "ye app kya karta hai"
    /\b(this|the|ye|yeh|is)\s+(project|repo|repository|codebase|app)\b/i.test(q)
  );
}

function buildRepoOverview(record: StoredRepo): string {
  const byDir = new Map<string, string[]>();
  for (const f of record.files) {
    const parts = f.path.replace(/\\/g, '/').split('/');
    const dir = parts.length > 1 ? parts.slice(0, -1).join('/') : '.';
    const base = parts[parts.length - 1] ?? f.path;
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir)!.push(base);
  }

  const lines: string[] = [];
  const readme = record.files.find((f) => /^readme(\.(md|mdx|txt))?$/i.test(f.path));
  lines.push(`Repository: ${record.owner}/${record.name}`);
  lines.push(
    `Files: ${record.files.length} · Symbols: ${record.parsedFiles.reduce(
      (n, p) => n + p.symbols.length,
      0,
    )}`,
  );
  lines.push('Directory & file tree (top-level layout):');

  const dirs = [...byDir.keys()].sort();
  for (const dir of dirs.slice(0, 40)) {
    const files = byDir.get(dir)!.sort();
    lines.push(
      `  ${dir}/ (${files.length}): ${files.slice(0, 8).join(', ')}${files.length > 8 ? ', …' : ''
      }`,
    );
  }
  if (dirs.length > 40) {
    lines.push(`  … and ${dirs.length - 40} more directories`);
  }

  const exported = record.parsedFiles
    .flatMap((p) =>
      p.symbols
        .filter((s) => s.exported)
        .map((s) => `${s.name} (${s.kind}) — ${s.filePath}:${s.startLine}`),
    )
    .slice(0, 30);

  if (exported.length > 0) {
    lines.push('');
    lines.push('Exported symbols (sample):');
    for (const s of exported) lines.push(`  - ${s}`);
  }

  // The README usually says what the project is for, which file names alone can't.
  if (readme) {
    lines.push('', 'README (start):', readme.content.slice(0, 3000));
  }

  return lines.join('\n');
}

function extractFollowUpContext(
  history: AskHistoryItem[] | undefined,
  currentQuestion: string,
): { activeFiles: string[]; anchorQuestion: string | null; isFollowUp: boolean } {
  const safeHistory = history ?? [];
  const qLower = currentQuestion.toLowerCase();

  const activeFiles: string[] = [];
  for (let i = safeHistory.length - 1; i >= 0; i -= 1) {
    const item = safeHistory[i];
    if (item.role === 'assistant' && item.citedFiles) {
      for (const f of item.citedFiles) {
        if (!activeFiles.includes(f)) activeFiles.push(f);
      }
      if (activeFiles.length >= 6) break;
    }
  }

  let anchorQuestion: string | null = null;
  for (let i = safeHistory.length - 1; i >= 0; i -= 1) {
    const item = safeHistory[i];
    if (item.role !== 'user') continue;
    const t = item.content.trim();
    const pureMeta =
      /^(hinglish|hindi|english|iso|isko)?\s*(mein|me)?\s*(samjhao|batao|explain|short|brief|detail)?\s*$/i.test(
        t,
      ) || /^(can i|kya main|follow up)/i.test(t);
    if (!pureMeta && t.length > 10) {
      anchorQuestion = t;
      break;
    }
  }

  const mentionsActiveFile = activeFiles.some((f) => {
    const base = f
      .split('/')
      .pop()
      ?.toLowerCase()
      .replace(/\.(tsx?|jsx?)$/, '');
    return Boolean(base && qLower.includes(base));
  });

  // "this repo" is about the whole project, not about the previous answer.
  const q = currentQuestion.replace(
    /\b(this|the|ye|yeh|is)\s+(project|repo|repository|codebase|app)\b/gi,
    '',
  );
  const followUpSignals =
    /\b(this|these|it|its|them|same|above|previous|more|further|continue|that (one|file|function|class)|I was talking about|hinglish|hindi|english|samjhao|iso|isko|iska|isme|us file|ye file|wahi|aur batao|matlab)\b/i;

  // Short length alone is not enough: "where is auth handled?" is a new topic.
  const isFollowUp =
    !mentionsActiveFile &&
    !isBroadOverviewQuestion(currentQuestion) &&
    (followUpSignals.test(q) ||
      (activeFiles.length > 0 && q.trim().split(/\s+/).length <= 3));

  return { activeFiles, anchorQuestion, isFollowUp };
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
    // Fall back to plain text if the model didn't emit strict JSON.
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
        chunks.map(
          (c) =>
            `${c.filePath}${c.symbolName ? ` (${c.symbolName})` : ''}\n${c.content}`,
        ),
      );
      for (let i = 0; i < chunks.length; i += 1) {
        chunks[i].embedding = vectors[i];
      }
      record.embeddingsReady = true;
    } catch (err) {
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
    history?: AskHistoryItem[],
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

    const { activeFiles, anchorQuestion, isFollowUp } = extractFollowUpContext(
      history,
      trimmedQuestion,
    );

    let retrievalQuery = trimmedQuestion;
    if (isFollowUp) {
      const parts = [trimmedQuestion];
      if (anchorQuestion && anchorQuestion.toLowerCase() !== trimmedQuestion.toLowerCase()) {
        parts.push(anchorQuestion);
      }
      if (activeFiles.length > 0) {
        parts.push(
          activeFiles.map((f) => f.split('/').pop() ?? f).join(' '),
        );
      }
      retrievalQuery = parts.join(' ');
    }

    let queryEmbedding: number[] | undefined;
    if (this.embeddingProvider && record.embeddingsReady) {
      try {
        queryEmbedding = await this.embeddingProvider.embedQuery(retrievalQuery);
      } catch (err) {
        console.warn(
          '[code-atlas-backend] Query embedding failed; using keyword retrieval:',
          err instanceof Error ? err.message : String(err),
        );
      }
    }

    const retrieved = retrieveChunks(record.chunks, retrievalQuery, {
      queryEmbedding,
      topK: 14,
      maxPerFile: 3,
      preferredFiles: isFollowUp ? activeFiles : undefined,
    });

    const distinctFiles = new Set(retrieved.map((r) => r.chunk.filePath)).size;
    const needsOverview =
      isBroadOverviewQuestion(trimmedQuestion) || (distinctFiles < 2 && !isFollowUp);

    const repoOverview = needsOverview ? buildRepoOverview(record) : undefined;

    const { systemInstruction, userPrompt } = buildQaPrompt(
      `${record.owner}/${record.name}`,
      trimmedQuestion,
      language,
      retrieved,
      repoOverview,
      history,
      isFollowUp ? activeFiles : undefined,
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
        `Gemini Q&A request failed: ${err instanceof Error ? err.message : String(err)
        }`,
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