import fs from 'node:fs/promises';
import path from 'node:path';
import ignore, { type Ignore } from 'ignore';
import {
  CODE_ATLAS_LIMITS,
  type RepoFile,
  type SupportedExtension,
} from '@code-atlas/shared';
import { AppError } from '../errors.js';

const ALWAYS_IGNORED_DIRS = new Set([
  '.git',
  'node_modules',
  '.next',
  '.nuxt',
  '.turbo',
  'coverage',
]);

const SUPPORTED_EXT_SET = new Set<string>(CODE_ATLAS_LIMITS.SUPPORTED_EXTENSIONS);

export interface WalkResult {
  files: RepoFile[];
  totalBytes: number;
  skippedCount: number;
  warnings: string[];
}

interface IgnoreLayer {
  baseRelDir: string;
  matcher: Ignore;
}

function toPosix(relPath: string): string {
  return relPath.split(path.sep).join('/');
}

function isIgnoredByLayers(
  layers: IgnoreLayer[],
  relPosixPath: string,
  isDir: boolean,
): boolean {
  let ignored = false;
  for (const layer of layers) {
    let pathForLayer = relPosixPath;
    if (layer.baseRelDir !== '') {
      const prefix = `${layer.baseRelDir}/`;
      if (!relPosixPath.startsWith(prefix)) continue;
      pathForLayer = relPosixPath.slice(prefix.length);
    }
    const candidate = isDir ? `${pathForLayer}/` : pathForLayer;
    const result = layer.matcher.test(candidate);
    if (result.ignored) {
      ignored = true;
    } else if (result.unignored) {
      ignored = false;
    }
  }
  return ignored;
}

async function loadGitignoreLayer(
  absDir: string,
  baseRelDir: string,
): Promise<IgnoreLayer | undefined> {
  const gitignorePath = path.join(absDir, '.gitignore');
  try {
    const raw = await fs.readFile(gitignorePath, 'utf8');
    const matcher = ignore().add(raw);
    return { baseRelDir, matcher };
  } catch {
    return undefined;
  }
}

function countLines(content: string): number {
  if (content.length === 0) return 0;
  let lines = 1;
  for (let i = 0; i < content.length; i += 1) {
    if (content.charCodeAt(i) === 10) lines += 1;
  }
  return lines;
}

/**
 * Walks a repository directory respecting .gitignore files and enforcing
 * approved file-extension, file-size, total-size, and file-count limits.
 */
export async function walkRepositoryFiles(
  repoDir: string,
): Promise<WalkResult> {
  const files: RepoFile[] = [];
  const warnings: string[] = [];
  let totalBytes = 0;
  let skippedCount = 0;

  async function visit(
    currentAbsDir: string,
    currentRelPosix: string,
    parentLayers: IgnoreLayer[],
  ): Promise<void> {
    const layers = [...parentLayers];
    const localLayer = await loadGitignoreLayer(currentAbsDir, currentRelPosix);
    if (localLayer) {
      layers.push(localLayer);
    }

    const entries = await fs.readdir(currentAbsDir, { withFileTypes: true });
    // Sort deterministically so file order is identical across OSes
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absPath = path.join(currentAbsDir, entry.name);
      const relPosix = currentRelPosix
        ? `${currentRelPosix}/${entry.name}`
        : entry.name;

      // Skip symlinks to prevent escaping repository bounds
      if (entry.isSymbolicLink()) {
        skippedCount += 1;
        warnings.push(`Skipped symlink: ${relPosix}`);
        continue;
      }

      if (entry.isDirectory()) {
        if (ALWAYS_IGNORED_DIRS.has(entry.name)) {
          continue;
        }
        if (isIgnoredByLayers(layers, relPosix, true)) {
          continue;
        }
        await visit(absPath, relPosix, layers);
        continue;
      }

      if (!entry.isFile()) {
        skippedCount += 1;
        continue;
      }

      if (isIgnoredByLayers(layers, relPosix, false)) {
        skippedCount += 1;
        continue;
      }

      const stat = await fs.stat(absPath);
      totalBytes += stat.size;
      if (totalBytes > CODE_ATLAS_LIMITS.MAX_REPO_BYTES) {
        throw new AppError(
          'REPO_TOO_LARGE',
          413,
          `Repository exceeds maximum allowed size of ${CODE_ATLAS_LIMITS.MAX_REPO_BYTES / (1024 * 1024)} MB.`,
        );
      }

      const ext = path.extname(entry.name).toLowerCase();
      if (!SUPPORTED_EXT_SET.has(ext)) {
        skippedCount += 1;
        continue;
      }

      if (stat.size > CODE_ATLAS_LIMITS.MAX_FILE_BYTES) {
        throw new AppError(
          'FILE_TOO_LARGE',
          413,
          `File "${relPosix}" exceeds the maximum allowed size of 1 MB.`,
          { filePath: relPosix, sizeBytes: stat.size },
        );
      }

      if (files.length >= CODE_ATLAS_LIMITS.MAX_FILES) {
        throw new AppError(
          'TOO_MANY_FILES',
          413,
          `Repository exceeds maximum supported file count of ${CODE_ATLAS_LIMITS.MAX_FILES}.`,
        );
      }

      const content = await fs.readFile(absPath, 'utf8');
      files.push({
        path: toPosix(relPosix),
        extension: ext as SupportedExtension,
        sizeBytes: stat.size,
        lineCount: countLines(content),
        content,
      });
    }
  }

  await visit(repoDir, '', []);

  if (files.length === 0) {
    throw new AppError(
      'NO_SUPPORTED_FILES',
      422,
      'Repository contains no supported JavaScript or TypeScript files (.js, .jsx, .ts, .tsx).',
    );
  }

  return { files, totalBytes, skippedCount, warnings };
}
