import crypto from 'node:crypto';
import type { RepoSummary } from '@code-atlas/shared';
import { AppError } from '../errors.js';
import {
  RepoStore,
  toRepoSummary,
  type StoredRepo,
} from '../store/repoStore.js';
import { validateGitHubUrl } from './validateUrl.js';
import { cleanupTempDir, cloneRepository } from './cloneRepo.js';
import { walkRepositoryFiles } from './walkFiles.js';

export type PostIngestHook = (record: StoredRepo) => void | Promise<void>;

export interface IngestServiceOptions {
  store: RepoStore;
  cloneTimeoutMs?: number;
  onIngested?: PostIngestHook;
  cloneFn?: typeof cloneRepository;
}

export class IngestService {
  private readonly store: RepoStore;
  private readonly cloneTimeoutMs?: number;
  private readonly onIngested?: PostIngestHook;
  private readonly cloneFn: typeof cloneRepository;
  private inFlight = false;

  constructor(options: IngestServiceOptions) {
    this.store = options.store;
    this.cloneTimeoutMs = options.cloneTimeoutMs;
    this.onIngested = options.onIngested;
    this.cloneFn = options.cloneFn ?? cloneRepository;
  }

  public isIngestionInFlight(): boolean {
    return this.inFlight;
  }

  public async ingestFromUrl(rawUrl: unknown): Promise<RepoSummary> {
    const validated = validateGitHubUrl(rawUrl);

    if (this.inFlight) {
      throw new AppError(
        'INGESTION_IN_PROGRESS',
        429,
        'Another repository ingestion is already in progress. Please try again shortly.',
      );
    }

    this.inFlight = true;
    let tempDir: string | undefined;
    try {
      const cloned = await this.cloneFn({
        cloneUrl: validated.cloneUrl,
        timeoutMs: this.cloneTimeoutMs,
      });
      tempDir = cloned.tempDir;

      const walked = await walkRepositoryFiles(cloned.repoDir);
      const now = Date.now();
      const record: StoredRepo = {
        id: crypto.randomUUID(),
        owner: validated.owner,
        name: validated.repo,
        url: validated.displayUrl,
        files: walked.files,
        totalBytes: walked.totalBytes,
        skippedCount: walked.skippedCount,
        warnings: walked.warnings,
        parsedFiles: [],
        parseErrorCount: 0,
        createdAt: now,
        expiresAt: now + this.store.getTtlMs(),
      };

      if (this.onIngested) {
        await this.onIngested(record);
      }

      this.store.set(record);
      return toRepoSummary(record);
    } finally {
      if (tempDir) {
        await cleanupTempDir(tempDir);
      }
      this.inFlight = false;
    }
  }
}
