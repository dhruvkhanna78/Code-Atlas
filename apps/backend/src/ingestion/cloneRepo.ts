import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { simpleGit } from 'simple-git';
import { CODE_ATLAS_LIMITS } from '@code-atlas/shared';
import { AppError } from '../errors.js';

export interface CloneOptions {
  cloneUrl: string;
  timeoutMs?: number;
}

export interface ClonedRepo {
  tempDir: string;
  repoDir: string;
}

function isTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('block timeout') ||
    msg.includes('timed out') ||
    msg.includes('timeout')
  );
}

function isInaccessibleRepoError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    msg.includes('repository not found') ||
    msg.includes('not found') ||
    msg.includes('could not read username') ||
    msg.includes('authentication failed') ||
    msg.includes('access denied') ||
    msg.includes('terminal prompts disabled')
  );
}

/**
 * Shallow-clones a public GitHub repository into a fresh temporary directory
 * with a strict timeout and disabled interactive prompts/hooks.
 */
export async function cloneRepository(
  options: CloneOptions,
): Promise<ClonedRepo> {
  const timeoutMs = options.timeoutMs ?? CODE_ATLAS_LIMITS.CLONE_TIMEOUT_MS;
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'code-atlas-'));
  const repoDir = path.join(tempDir, 'repo');

  const abortController = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abortController.abort();
  }, timeoutMs);

  try {
    const git = simpleGit({
      timeout: { block: timeoutMs },
      abort: abortController.signal,
      config: [
        'core.symlinks=false',
      ],
    });

    await git
      .env('GIT_TERMINAL_PROMPT', '0')
      .env('GIT_ALLOW_PROTOCOL', 'https')
      .clone(options.cloneUrl, repoDir, [
      '--depth',
      '1',
      '--single-branch',
      '--no-tags',
    ]);

    return { tempDir, repoDir };
  } catch (err) {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});

    if (timedOut || isTimeoutError(err)) {
      throw new AppError(
        'CLONE_TIMEOUT',
        504,
        `Cloning repository exceeded the ${Math.round(timeoutMs / 1000)}-second timeout.`,
      );
    }

    if (isInaccessibleRepoError(err)) {
      throw new AppError(
        'REPO_NOT_ACCESSIBLE',
        404,
        'Repository could not be found or is not publicly accessible.',
      );
    }

    const detail = err instanceof Error ? err.message : String(err);
    throw new AppError(
      'CLONE_FAILED',
      502,
      `Failed to clone repository: ${detail}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

export async function cleanupTempDir(tempDir: string): Promise<void> {
  await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
}
