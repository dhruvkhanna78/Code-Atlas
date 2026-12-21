import type {
  GraphData,
  GraphEdge,
  GraphNode,
  ParsedFile,
  RepoFile,
  RepoSummary,
} from '@code-atlas/shared';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';
import type { DirectedGraph } from 'graphology';
import type { CodeChunk } from '../qa/chunker.js';

export interface StoredRepo {
  id: string;
  owner: string;
  name: string;
  url: string;
  files: RepoFile[];
  totalBytes: number;
  skippedCount: number;
  warnings: string[];
  parsedFiles: ParsedFile[];
  parseErrorCount: number;
  graph?: DirectedGraph<GraphNode, GraphEdge>;
  graphData?: GraphData;
  chunks?: CodeChunk[];
  embeddingsReady?: boolean;
  createdAt: number;
  expiresAt: number;
}

export function toRepoSummary(record: StoredRepo): RepoSummary {
  return {
    id: record.id,
    owner: record.owner,
    name: record.name,
    url: record.url,
    status: record.graphData ? 'ready' : 'ingested',
    fileCount: record.files.length,
    totalBytes: record.totalBytes,
    skippedCount: record.skippedCount,
    warnings: record.warnings,
    graphSummary: record.graphData?.summary,
    parseErrorCount: record.parseErrorCount,
    createdAt: new Date(record.createdAt).toISOString(),
    expiresAt: new Date(record.expiresAt).toISOString(),
  };
}

export class RepoStore {
  private readonly repos = new Map<string, StoredRepo>();
  private readonly ttlMs: number;
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    ttlMs: number = CODE_ATLAS_LIMITS.DEFAULT_TTL_MS,
    cleanupIntervalMs: number = 60_000,
  ) {
    this.ttlMs = ttlMs;
    if (cleanupIntervalMs > 0) {
      this.cleanupTimer = setInterval(() => this.sweepExpired(), cleanupIntervalMs);
      this.cleanupTimer.unref();
    }
  }

  public getTtlMs(): number {
    return this.ttlMs;
  }

  public set(record: StoredRepo): void {
    this.sweepExpired();
    this.repos.set(record.id, record);
  }

  public get(id: string): StoredRepo | undefined {
    const record = this.repos.get(id);
    if (!record) return undefined;
    if (Date.now() >= record.expiresAt) {
      this.repos.delete(id);
      return undefined;
    }
    return record;
  }

  public delete(id: string): boolean {
    return this.repos.delete(id);
  }

  public list(): StoredRepo[] {
    this.sweepExpired();
    return Array.from(this.repos.values());
  }

  public sweepExpired(now: number = Date.now()): number {
    let removed = 0;
    for (const [id, record] of this.repos.entries()) {
      if (now >= record.expiresAt) {
        this.repos.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  public clear(): void {
    this.repos.clear();
  }

  public stopCleanup(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }
}
